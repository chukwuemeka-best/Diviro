import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function eligibleAuthor(person: any, cutoff: number) {
  return Number.isInteger(person?.death_year) && person.death_year <= cutoff;
}

function eligibleBook(book: any, cutoff: number) {
  const authors = Array.isArray(book?.authors) ? book.authors : [];
  const translators = Array.isArray(book?.translators) ? book.translators : [];
  const formats = book?.formats || {};
  const hasHtml = Boolean(formats["text/html"] || formats["text/html; charset=utf-8"]);
  return book?.copyright === false &&
    authors.length > 0 &&
    authors.every((person: any) => eligibleAuthor(person, cutoff)) &&
    translators.every((person: any) => eligibleAuthor(person, cutoff)) &&
    hasHtml &&
    Number.isInteger(book?.id);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "METHOD_NOT_ALLOWED", message: "Use POST for public-book search." }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const query = String(body?.query || "").trim();
    if (query.length < 2 || query.length > 80) {
      return reply({ error: "INVALID_SEARCH", message: "Enter a search between 2 and 80 characters." }, 400);
    }

    // Nigeria's general literary-work term is 70 years after the end of the author's death year.
    // For 2026, a known death year of 1955 or earlier has passed that term.
    // Unknown dates and works with any later-dying author/translator are excluded.
    const cutoff = new Date().getUTCFullYear() - 71;
    const url = new URL("https://gutendex.com/books");
    url.searchParams.set("search", query);
    url.searchParams.set("copyright", "false");
    url.searchParams.set("page", "1");

    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Diviro-Public-Library/1.0" },
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) {
      return reply({ error: "CATALOGUE_UNAVAILABLE", message: "The public-book catalogue is temporarily unavailable. Please try again." }, 502);
    }

    const data = await response.json();
    const books = Array.isArray(data?.results) ? data.results : [];
    const results = books
      .filter((book: any) => eligibleBook(book, cutoff))
      .slice(0, 16)
      .map((book: any) => ({
        title: String(book.title || "Untitled"),
        author: (book.authors || []).map((a: any) => a.name).filter(Boolean).join(", "),
        language: (book.languages || []).join(", "),
        downloads: Number(book.download_count || 0),
        // Return the direct HTML reading file so readers can open the text without an account or extra catalogue step.
        url: String(formats["text/html; charset=utf-8"] || formats["text/html"]),
        source: "Project Gutenberg",
      }));

    return reply({
      results,
      total: results.length,
      source: "Project Gutenberg catalogue via Gutendex",
      access: "public",
      stored: false,
      cutoff_author_death_year: cutoff,
    });
  } catch (error) {
    const timeout = error instanceof DOMException && error.name === "TimeoutError";
    return reply({
      error: timeout ? "CATALOGUE_TIMEOUT" : "SEARCH_FAILED",
      message: timeout ? "The public-book catalogue took too long to respond. Please try again." : "The public-book search could not be completed. Please try again.",
    }, 502);
  }
});
