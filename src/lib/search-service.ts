import { getPool } from "./db";
import { embed, embeddingsEnabled, toVectorLiteral } from "./embeddings";
import { parseQuery, type QueryFilters } from "./query-parser";
import { buildSearchSql, rowToResult, type ProductResult, type ProductRow } from "./search";

export type SearchResponse = {
  query: string;
  filters: QueryFilters;
  parser: "claude" | "heuristic";
  mode: "hybrid" | "keyword";
  results: ProductResult[];
};

export async function searchProducts(query: string): Promise<SearchResponse> {
  const [{ filters, parser }, embedding] = await Promise.all([
    parseQuery(query),
    // Embed the raw query in parallel with parsing to save a round trip.
    embeddingsEnabled() ? embed([query]).then(([v]) => toVectorLiteral(v)) : Promise.resolve(null),
  ]);

  const sql = buildSearchSql(filters, { embedding, rawQuery: query });
  const { rows } = await getPool().query<ProductRow>(sql.text, sql.values);

  return {
    query,
    filters,
    parser,
    mode: embedding ? "hybrid" : "keyword",
    results: rows.map(rowToResult),
  };
}
