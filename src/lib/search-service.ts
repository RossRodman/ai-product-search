import { getDb } from "./db";
import { embed, embeddingsEnabled } from "./embeddings";
import type { QueryFilters } from "./query-filters";
import { parseQuery, type ParsedQuery } from "./query-parser";
import { buildSearchQuery, rowToResult } from "./search";
import type { SearchResponse } from "./search-response";
import { createTtlCache } from "./ttl-cache";

const parsedQueries = createTtlCache<ParsedQuery>(500, 60 * 60 * 1000);

const cacheKey = (query: string) => query.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

async function parseWithCache(query: string) {
  const key = cacheKey(query);
  const hit = parsedQueries.get(key);
  if (hit) return { ...hit, cached: true };

  const parsed = await parseQuery(query);
  if (parsed.parser !== "rules") parsedQueries.set(key, parsed);
  return { ...parsed, cached: false };
}

export async function searchProducts(query: string, userFilters?: QueryFilters): Promise<SearchResponse> {
  const [{ filters, parser, cached }, embedding] = await Promise.all([
    userFilters ? { filters: userFilters, parser: "user" as const, cached: false } : parseWithCache(query),
    embeddingsEnabled() ? embed([query]).then(([v]) => v) : Promise.resolve(null),
  ]);

  const rows = await buildSearchQuery(getDb(), filters, { embedding, rawQuery: query });

  return {
    query,
    filters,
    parser,
    cached,
    mode: embedding ? "hybrid" : "keyword",
    results: rows.map(rowToResult),
  };
}
