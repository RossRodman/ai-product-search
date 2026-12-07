import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/schema";
import { SeedCatalogSchema, seedCatalog } from "@/lib/seed";

const url = process.env.DATABASE_URL;
const catalog = SeedCatalogSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8")),
);

describe.skipIf(!url)("pnpm db:seed", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  const { products } = schema;

  afterAll(() => pool.end());

  it("loads exactly the catalog, with prices and stock from the JSON", async () => {
    await seedCatalog(db, catalog);

    const rows = await db
      .select({ id: products.id, priceCents: products.priceCents, stockQty: products.stockQty })
      .from(products);
    const byId = new Map(rows.map((r) => [r.id, r]));

    expect(rows).toHaveLength(catalog.length);
    for (const p of catalog) {
      expect(byId.get(p.id)).toEqual({ id: p.id, priceCents: p.price_cents, stockQty: p.stock_qty });
    }
  });

  it("is idempotent, restores edited rows and removes products not in the catalog", async () => {
    const first = catalog[0];
    await db.update(products).set({ priceCents: 1 }).where(eq(products.id, first.id));
    await db.insert(products).values({
      id: "p999",
      name: "Stale product",
      brand: "Old",
      category: "snacks",
      description: "Not in the catalog",
      priceCents: 100,
      searchText: "stale",
    });

    const result = await seedCatalog(db, catalog);

    expect(result).toEqual({ upserted: catalog.length, removed: 1 });
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(products);
    expect(count).toBe(catalog.length);
    const [restored] = await db.select().from(products).where(eq(products.id, first.id));
    expect(restored.priceCents).toBe(first.price_cents);
  });
});
