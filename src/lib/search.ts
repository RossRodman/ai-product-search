import type { QueryFilters } from "./query-parser";

/** A product as returned to the client. Every field is copied from a DB row. */
export type ProductResult = {
  id: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  dietary: string[];
  price: { cents: number; currency: string; formatted: string };
  inStock: boolean;
  stockQty: number;
  score: number;
};

export type ProductRow = {
  id: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  dietary: string[];
  price_cents: number;
  currency: string;
  stock_qty: number;
  score: number;
};

export function rowToResult(row: ProductRow): ProductResult {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    description: row.description,
    dietary: row.dietary,
    price: {
      cents: row.price_cents,
      currency: row.currency,
      formatted: new Intl.NumberFormat("en-US", { style: "currency", currency: row.currency }).format(
        row.price_cents / 100,
      ),
    },
    inStock: row.stock_qty > 0,
    stockQty: row.stock_qty,
    score: Number(row.score),
  };
}

/**
 * Hybrid search: hard filters in WHERE, ranking = vector similarity (meaning,
 * synonyms, other languages) + trigram similarity (typos, exact words).
 * Without an embedding it falls back to trigram-only ranking.
 */
export function buildSearchSql(
  filters: QueryFilters,
  opts: { embedding: string | null; rawQuery: string; limit?: number },
): { text: string; values: unknown[] } {
  const values: unknown[] = [];
  const p = (v: unknown) => {
    values.push(v);
    return `$${values.length}`;
  };

  const where: string[] = [];
  if (filters.category) where.push(`category = ${p(filters.category)}`);
  if (filters.dietary.length) where.push(`dietary @> ${p(filters.dietary)}::text[]`);
  if (filters.min_price_usd != null) where.push(`price_cents >= ${p(Math.round(filters.min_price_usd * 100))}`);
  if (filters.max_price_usd != null) where.push(`price_cents <= ${p(Math.round(filters.max_price_usd * 100))}`);
  if (filters.in_stock_only) where.push(`stock_qty > 0`);

  const textQ = p(`${filters.semantic_query} ${opts.rawQuery}`.trim());
  const trigram = `word_similarity(${textQ}, search_text)`;
  const score = opts.embedding
    ? `(0.75 * (1 - (embedding <=> ${p(opts.embedding)}::vector)) + 0.25 * ${trigram})`
    : trigram;

  const orderBy =
    filters.sort === "price_asc"
      ? "price_cents ASC, score DESC"
      : filters.sort === "price_desc"
        ? "price_cents DESC, score DESC"
        : "score DESC";

  const text = `
    SELECT id, name, brand, category, description, dietary, price_cents, currency, stock_qty,
           ${score} AS score
    FROM products
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY ${orderBy}
    LIMIT ${p(opts.limit ?? 20)}`;

  return { text, values };
}
