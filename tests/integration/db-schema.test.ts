import { TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { parseQueryHeuristic } from "@/lib/query-parser";
import * as schema from "@/lib/schema";
import { buildSearchQuery, rowToResult } from "@/lib/search";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("database schema (after migrations)", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  afterAll(() => pool.end());

  it("has the pgvector and pg_trgm extensions", async () => {
    const { rows } = await pool.query<{ extname: string }>(
      "SELECT extname FROM pg_extension WHERE extname IN ('vector', 'pg_trgm') ORDER BY extname",
    );
    expect(rows.map((r) => r.extname)).toEqual(["pg_trgm", "vector"]);
  });

  it("has HNSW and GIN indexes on products", async () => {
    const { rows } = await pool.query<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'products'",
    );
    const defs = Object.fromEntries(rows.map((r) => [r.indexname, r.indexdef]));
    expect(defs.products_embedding_idx).toMatch(/USING hnsw \(embedding vector_cosine_ops\)/);
    expect(defs.products_trgm_idx).toMatch(/USING gin \(search_text gin_trgm_ops\)/);
    expect(defs.products_dietary_idx).toMatch(/USING gin \(dietary\)/);
    expect(defs.products_category_idx).toBeDefined();
    expect(defs.products_price_idx).toBeDefined();
  });

  it("rejects negative prices", async () => {
    await expect(
      pool.query(
        "INSERT INTO products (id, name, brand, category, description, price_cents, search_text) VALUES ('neg', 'x', 'x', 'snacks', 'x', -1, 'x')",
      ),
    ).rejects.toThrow(/products_price_cents_check/);
  });

  it("runs the hybrid search query and returns prices from the DB", async () => {
    const vector = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0));
    const rolledBack = db.transaction(async (tx) => {
      await tx.insert(schema.products).values([
        {
          id: "t1",
          name: "Pea Protein Isolate",
          brand: "GreenRoot",
          category: "protein",
          description: "Vegan protein powder",
          dietary: ["vegan"],
          priceCents: 3499,
          stockQty: 5,
          searchText: "pea protein isolate vegan protein powder",
          embedding: vector,
        },
        {
          id: "t2",
          name: "Whey Protein",
          brand: "IronLeaf",
          category: "protein",
          description: "Whey protein powder",
          dietary: ["vegetarian"],
          priceCents: 2999,
          stockQty: 5,
          searchText: "whey protein powder",
          embedding: vector,
        },
      ]);

      const filters = parseQueryHeuristic("vegan protein under $40");
      const rows = await buildSearchQuery(tx, filters, { embedding: vector, rawQuery: "vegan protein" });
      const results = rows.map(rowToResult);

      const own = results.filter((r) => r.id === "t1" || r.id === "t2");

      expect(own.map((r) => r.id)).toEqual(["t1"]);
      expect(own[0].price).toEqual({ cents: 3499, currency: "USD", formatted: "$34.99" });
      expect(own[0].score).toBeGreaterThan(0);
      expect(results[0].id).toBe("t1");
      expect(results.every((r) => Number.isFinite(r.score))).toBe(true);
      expect(results.every((r) => r.price.cents <= 4000 && r.inStock && r.dietary.includes("vegan"))).toBe(
        true,
      );

      tx.rollback();
    });

    await expect(rolledBack).rejects.toThrow(TransactionRollbackError);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM products WHERE id IN ('t1', 't2')");
    expect(rows[0]).toEqual({ n: 0 });
  });
});
