import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
}

function allowedProvider(url: URL) {
  return (
    (url.origin === "https://www.googleapis.com" && url.pathname === "/books/v1/volumes") ||
    (url.origin === "https://openlibrary.org" && url.pathname === "/search.json") ||
    (url.origin === "https://gutendex.com" && url.pathname === "/books")
  );
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "METHOD_NOT_ALLOWED" }, 405);

  try {
    const projectUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!projectUrl || !anonKey) return reply({ error: "SERVER_CONFIG", message: "Library search is not configured yet." }, 500);

    // Public guest access is intentional; require the project's public API key.
    if (req.headers.get("apikey") !== anonKey) return reply({ error: "UNAUTHORIZED" }, 401);

    const body = await req.json();
    const sourceId = String(body?.source_id || "");
    const query = String(body?.query || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(sourceId) || !query || query.length > 80) {
      return reply({ error: "INVALID_SEARCH", message: "Choose a library and enter 1–80 characters." }, 400);
    }

    const sourceUrl = new URL("/rest/v1/library_sources", projectUrl);
    sourceUrl.searchParams.set("select", "id,name,url,enabled,school_id");
    sourceUrl.searchParams.set("id", "eq." + sourceId);
    sourceUrl.searchParams.set("enabled", "eq.true");
    sourceUrl.searchParams.set("limit", "1");

    const sourceResponse = await fetch(sourceUrl, {
      headers: { apikey: anonKey, Authorization: "Bearer " + anonKey },
      signal: AbortSignal.timeout(7000),
    });
    if (!sourceResponse.ok) return reply({ error: "SOURCE_LOOKUP_FAILED", message: "Could not load this library's settings." }, 502);
    const sources = await sourceResponse.json();
    const source = Array.isArray(sources) ? sources[0] : null;
    if (!source) return reply({ error: "SOURCE_NOT_AVAILABLE", message: "This library is disabled or unavailable." }, 404);

    const target = String(source.url || "").replaceAll("{q}", encodeURIComponent(query));
    let targetUrl: URL;
    try { targetUrl = new URL(target); } catch { return reply({ error: "INVALID_PROVIDER_ADDRESS" }, 400); }
    if (targetUrl.protocol !== "https:" || !allowedProvider(targetUrl)) {
      return reply({ error: "UNSUPPORTED_PROVIDER", message: "This provider is not supported by secure library search." }, 400);
    }

    let providerResponse: Response;
    try {
      providerResponse = await fetch(targetUrl, {
        headers: { Accept: "application/json", "User-Agent": "Diviro-Library/1.0" },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      return reply({
        error: timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_UNREACHABLE",
        message: timedOut ? "The book provider took too long to respond. Try again." : "The book provider could not be contacted.",
      }, 502);
    }
    if (!providerResponse.ok) {
      return reply({ error: "PROVIDER_HTTP_ERROR", provider_status: providerResponse.status, message: "The book provider returned an error. Try again later." }, 502);
    }

    let data: unknown;
    try { data = await providerResponse.json(); } catch {
      return reply({ error: "PROVIDER_BAD_RESPONSE", message: "The book provider returned unreadable data." }, 502);
    }
    return reply({ provider: source.name, data });
  } catch {
    return reply({ error: "SEARCH_FAILED", message: "The library search could not be completed." }, 500);
  }
});
