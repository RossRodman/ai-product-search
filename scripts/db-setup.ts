/**
 * Creates the schema and loads data/products.json (with embeddings if OPENAI_API_KEY is set).
 * Safe to re-run: upserts by id. Run: npm run db:setup
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { embed, embeddingsEnabled, toVectorLiteral } from "../src/lib/embeddings";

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

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const root = process.cwd();

  await pool.query(readFileSync(join(root, "db", "schema.sql"), "utf8"));
  console.log("Schema ready");

  const products: SeedProduct[] = JSON.parse(readFileSync(join(root, "data", "products.json"), "utf8"));
  const texts = products.map(searchText);

  let vectors: (string | null)[] = products.map(() => null);
  if (embeddingsEnabled()) {
    vectors = [];
    for (let i = 0; i < texts.length; i += 100) {
      const batch = await embed(texts.slice(i, i + 100));
      vectors.push(...batch.map(toVectorLiteral));
    }
    console.log(`Embedded ${vectors.length} products`);
  } else {
    console.warn("OPENAI_API_KEY not set: loading without embeddings (keyword search only)");
  }

  for (const [i, p] of products.entries()) {
    await pool.query(
      `INSERT INTO products (id, name, brand, category, description, tags, dietary,
                             price_cents, currency, stock_qty, search_text, embedding, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::vector, now())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, brand = EXCLUDED.brand, category = EXCLUDED.category,
         description = EXCLUDED.description, tags = EXCLUDED.tags, dietary = EXCLUDED.dietary,
         price_cents = EXCLUDED.price_cents, currency = EXCLUDED.currency, stock_qty = EXCLUDED.stock_qty,
         search_text = EXCLUDED.search_text,
         embedding = COALESCE(EXCLUDED.embedding, products.embedding),
         updated_at = now()`,
      [p.id, p.name, p.brand, p.category, p.description, p.tags, p.dietary,
        p.price_cents, p.currency, p.stock_qty, texts[i], vectors[i]],
    );
  }
  console.log(`Loaded ${products.length} products`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
