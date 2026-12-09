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

function eligibleGutenbergBook(book: any, cutoff: number) {
  const authors = Array.isArray(book?.authors) ? book.authors : [];
  const translators = Array.isArray(book?.translators) ? book.translators : [];
  const formats = book?.formats || {};
  const html = formats["text/html; charset=utf-8"] || formats["text/html"];
  return book?.copyright === false &&
    authors.length > 0 &&
    authors.every((person: any) => eligibleAuthor(person, cutoff)) &&
    translators.every((person: any) => eligibleAuthor(person, cutoff)) &&
    typeof html === "string" && html.startsWith("https://") &&
    Number.isInteger(book?.id);
}

async function searchGutenberg(query: string, cutoff: number) {
  const url = new URL("https://gutendex.com/books");
  url.searchParams.set("search", query);
  url.searchParams.set("copyright", "false");
  url.searchParams.set("page", "1");
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Diviro-Public-Library/1.1 (school learning catalogue)" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("GUTENBERG_UNAVAILABLE");
  const data = await response.json();
  const books = Array.isArray(data?.results) ? data.results : [];
  return books.filter((book: any) => eligibleGutenbergBook(book, cutoff)).slice(0, 16).map((book: any) => {
    const formats = book.formats || {};
    return {
      title: String(book.title || "Untitled"),
      author: (book.authors || []).map((a: any) => a.name).filter(Boolean).join(", "),
      language: (book.languages || []).join(", "),
      downloads: Number(book.download_count || 0),
      url: String(formats["text/html; charset=utf-8"] || formats["text/html"]),
      source: "Project Gutenberg",
    };
  });
}

async function searchOpenLibrary(query: string) {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", query);
  url.searchParams.set("fields", "key,title,author_name,language,ebook_access,public_scan_b,ia");
  url.searchParams.set("ebook_access", "public");
  url.searchParams.set("public_scan_b", "true");
  url.searchParams.set("limit", "30");
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "Diviro-Public-Library/1.1 (school learning catalogue)" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("OPEN_LIBRARY_UNAVAILABLE");
  const data = await response.json();
  const docs = Array.isArray(data?.docs) ? data.docs : [];
  return docs.filter((book: any) =>
    book?.ebook_access === "public" &&
    book?.public_scan_b === true &&
    Array.isArray(book?.ia) &&
    book.ia.some((id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_.-]+$/.test(id))
  ).slice(0, 16).map((book: any) => {
    const identifier = book.ia.find((id: unknown) => typeof id === "string" && /^[a-zA-Z0-9_.-]+$/.test(id));
    return {
      title: String(book.title || "Untitled"),
      author: Array.isArray(book.author_name) ? book.author_name.join(", ") : "",
      language: Array.isArray(book.language) ? book.language.slice(0, 4).join(", ") : "",
      downloads: 0,
      url: "https://archive.org/details/" + encodeURIComponent(identifier),
      source: "Open Library / Internet Archive",
    };
  });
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

    // Keep the existing conservative Nigeria-focused Gutenberg eligibility rule.
    const cutoff = new Date().getUTCFullYear() - 71;
    const [gutenberg, openLibrary] = await Promise.allSettled([
      searchGutenberg(query, cutoff),
      searchOpenLibrary(query),
    ]);

    const primary = gutenberg.status === "fulfilled" ? gutenberg.value : [];
    const fallback = openLibrary.status === "fulfilled" ? openLibrary.value : [];
    const results = [...primary, ...fallback].slice(0, 20);
    const sources = [...new Set(results.map((book: any) => book.source))];

    if (!results.length && gutenberg.status === "rejected" && openLibrary.status === "rejected") {
      return reply({
        error: "CATALOGUES_UNAVAILABLE",
        message: "The book catalogues are temporarily unavailable. Please try again in a moment.",
        retryable: true,
      }, 503);
    }

    return reply({
      results,
      total: results.length,
      sources,
      source: sources.join(" + ") || "Public book catalogues",
      access: "public",
      stored: false,
      cutoff_author_death_year: cutoff,
      fallback_used: primary.length === 0 && fallback.length > 0,
    });
  } catch (_error) {
    return reply({
      error: "SEARCH_FAILED",
      message: "Search could not be completed. Please try again.",
      retryable: true,
    }, 502);
  }
});
