import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { getDb, getPool } from "../src/lib/db";
import { embed, embeddingsEnabled } from "../src/lib/embeddings";
import { products, type NewProduct } from "../src/lib/schema";

type SeedProduct = {
  id: string;
  name: string;
  brand: string;
  category: string;
  description: string;
  tags: string[];
  dietary: string[];
  price_cents: number;
  currency: string;
  stock_qty: number;
};

const searchText = (p: SeedProduct) =>
  [p.name, p.brand, p.category, p.description, ...p.tags, ...p.dietary].join(" ");

const excluded = (column: string) => sql.raw(`excluded.${column}`);

async function main() {
  const seed: SeedProduct[] = JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8"));
  const texts = seed.map(searchText);

  let vectors: (number[] | null)[] = seed.map(() => null);
  if (embeddingsEnabled()) {
    vectors = [];
    for (let i = 0; i < texts.length; i += 100) {
      vectors.push(...(await embed(texts.slice(i, i + 100))));
    }
    console.log(`Embedded ${vectors.length} products`);
  } else {
    console.warn("OPENAI_API_KEY not set: loading without embeddings (keyword search only)");
  }

  const rows: NewProduct[] = seed.map((p, i) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    description: p.description,
    tags: p.tags,
    dietary: p.dietary,
    priceCents: p.price_cents,
    currency: p.currency,
    stockQty: p.stock_qty,
    searchText: texts[i],
    embedding: vectors[i],
  }));

  await getDb()
    .insert(products)
    .values(rows)
    .onConflictDoUpdate({
      target: products.id,
      set: {
        name: excluded("name"),
        brand: excluded("brand"),
        category: excluded("category"),
        description: excluded("description"),
        tags: excluded("tags"),
        dietary: excluded("dietary"),
        priceCents: excluded("price_cents"),
        currency: excluded("currency"),
        stockQty: excluded("stock_qty"),
        searchText: excluded("search_text"),
        embedding: sql`coalesce(excluded.embedding, ${products.embedding})`,
        updatedAt: sql`now()`,
      },
    });

  console.log(`Loaded ${rows.length} products`);
  await getPool().end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
