import { and, arrayContains, asc, cosineDistance, desc, eq, gt, gte, lte, sql, type SQL } from "drizzle-orm";
import type { Database } from "./db";
import type { QueryFilters } from "./query-filters";
import { normalizeSearchQuery } from "./query-normalizer";
import { products } from "./schema";

export const RRF_K = 60;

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

export type ProductRow = Awaited<ReturnType<typeof buildSearchQuery>>[number];

export function rowToResult(row: ProductRow): ProductResult {
  return {
    id: row.id,
    name: row.name,
    brand: row.brand,
    category: row.category,
    description: row.description,
    dietary: row.dietary,
    price: {
      cents: row.priceCents,
      currency: row.currency,
      formatted: new Intl.NumberFormat("en-US", { style: "currency", currency: row.currency }).format(
        row.priceCents / 100,
      ),
    },
    inStock: row.stockQty > 0,
    stockQty: row.stockQty,
    score: Number(row.score),
  };
}

export function buildSearchQuery(
  db: Pick<Database, "select">,
  filters: QueryFilters,
  opts: { embedding: number[] | null; rawQuery: string; limit?: number },
) {
  const conditions: SQL[] = [];
  if (filters.category) conditions.push(eq(products.category, filters.category));
  if (filters.dietary.length) conditions.push(arrayContains(products.dietary, filters.dietary));
  if (filters.min_price_usd != null)
    conditions.push(gte(products.priceCents, Math.round(filters.min_price_usd * 100)));
  if (filters.max_price_usd != null)
    conditions.push(lte(products.priceCents, Math.round(filters.max_price_usd * 100)));
  if (filters.in_stock_only) conditions.push(gt(products.stockQty, 0));

  const text = normalizeSearchQuery(filters.semantic_query.trim() || opts.rawQuery.trim());
  const trigram = sql<number>`word_similarity(${text}, ${products.searchText})`;
  const keywordRank = sql<number>`row_number() over (order by ${trigram} desc, ${products.id} asc)`;
  const keywordRrf = sql<number>`(1.0 / (${RRF_K} + ${keywordRank}))`;

  const score = opts.embedding
    ? (() => {
        const distance = cosineDistance(products.embedding, opts.embedding);
        const semanticRank = sql<number>`row_number() over (order by ${distance} asc nulls last, ${products.id} asc)`;
        const semanticRrf = sql<number>`case when ${products.embedding} is null then 0.0 else 1.0 / (${RRF_K} + ${semanticRank}) end`;
        return sql<number>`(${keywordRrf} + ${semanticRrf})`;
      })()
    : keywordRrf;
  const byScore = desc(sql.identifier("score"));

  const orderBy =
    filters.sort === "price_asc"
      ? [asc(products.priceCents), byScore]
      : filters.sort === "price_desc"
        ? [desc(products.priceCents), byScore]
        : [byScore];

  return db
    .select({
      id: products.id,
      name: products.name,
      brand: products.brand,
      category: products.category,
      description: products.description,
      dietary: products.dietary,
      priceCents: products.priceCents,
      currency: products.currency,
      stockQty: products.stockQty,
      score: score.as("score"),
    })
    .from(products)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(...orderBy)
    .limit(opts.limit ?? 20);
}
