import { getDb } from "./db";
import { embed, embeddingsEnabled } from "./embeddings";
import type { QueryFilters } from "./query-filters";
import { parseQuery, type ParsedQuery } from "./query-parser";
import { buildSearchQuery, rowToResult, type ProductResult } from "./search";

export type SearchResponse = {
  query: string;
  filters: QueryFilters;
  parser: ParsedQuery["parser"];
  mode: "hybrid" | "keyword";
  results: ProductResult[];
};

export async function searchProducts(query: string): Promise<SearchResponse> {
  const [{ filters, parser }, embedding] = await Promise.all([
    parseQuery(query),
    embeddingsEnabled() ? embed([query]).then(([v]) => v) : Promise.resolve(null),
  ]);

  const rows = await buildSearchQuery(getDb(), filters, { embedding, rawQuery: query });

  return {
    query,
    filters,
    parser,
    mode: embedding ? "hybrid" : "keyword",
    results: rows.map(rowToResult),
  };
}
