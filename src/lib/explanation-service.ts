import { inArray } from "drizzle-orm";
import { getDb } from "./db";
import { explainResults, type ExplainProduct, type Explanation } from "./explanation";
import { products } from "./schema";
import { cacheKey, createTtlCache } from "./ttl-cache";

const explanations = createTtlCache<Explanation>(500, 60 * 60 * 1000);

async function loadProducts(ids: string[]): Promise<ExplainProduct[]> {
  const rows = await getDb()
    .select({
      id: products.id,
      name: products.name,
      brand: products.brand,
      category: products.category,
      dietary: products.dietary,
      description: products.description,
      stockQty: products.stockQty,
    })
    .from(products)
    .where(inArray(products.id, ids));
  const byId = new Map(rows.map(({ stockQty, ...row }) => [row.id, { ...row, inStock: stockQty > 0 }]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function explainSearch(query: string, ids: string[]) {
  const key = `${cacheKey(query)}|${ids.join(",")}`;
  const hit = explanations.get(key);
  if (hit) return { explanation: hit, cached: true };

  const explanation = await explainResults(query, await loadProducts(ids));
  if (explanation) explanations.set(key, explanation);
  return { explanation, cached: false };
}
