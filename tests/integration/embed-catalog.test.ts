import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncEmbeddings } from "@/lib/embed-catalog";
import * as schema from "@/lib/schema";
import { SeedCatalogSchema, seedCatalog } from "@/lib/seed";

const url = process.env.DATABASE_URL;
const catalog = SeedCatalogSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8")),
);

function fakeEmbedder(dimensions = 1536) {
  const calls: string[][] = [];
  const embed = async (texts: string[]) => {
    calls.push(texts);
    return texts.map(() => Array.from({ length: dimensions }, () => Math.random()));
  };
  return { embed, calls };
}

describe.skipIf(!url)("pnpm db:embed", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  const { products } = schema;

  beforeAll(() => seedCatalog(db, catalog));
  afterAll(() => pool.end());

  it("embeds new products in batches, then only products whose search text changed", async () => {
    const run = db.transaction(async (tx) => {
      await tx.update(products).set({ embedding: null, embeddingHash: null });

      const first = fakeEmbedder();
      expect(await syncEmbeddings(tx, first.embed)).toBe(catalog.length);
      expect(first.calls.map((c) => c.length)).toEqual([100, 100]);

      const idle = fakeEmbedder();
      expect(await syncEmbeddings(tx, idle.embed)).toBe(0);
      expect(idle.calls).toEqual([]);

      const [a, b] = catalog;
      await tx.update(products).set({ priceCents: 1, stockQty: 0 }).where(eq(products.id, a.id));
      await tx.update(products).set({ searchText: "changed text" }).where(eq(products.id, b.id));

      const next = fakeEmbedder();
      expect(await syncEmbeddings(tx, next.embed)).toBe(1);
      expect(next.calls).toEqual([["changed text"]]);

      tx.rollback();
    });

    await expect(run).rejects.toThrow(TransactionRollbackError);
  });

  it("lets pgvector reject vectors with the wrong dimensions", async () => {
    const run = db.transaction(async (tx) => {
      await tx.update(products).set({ embeddingHash: null });
      await syncEmbeddings(tx, fakeEmbedder(3).embed);
    });

    await expect(run).rejects.toMatchObject({ cause: { message: "expected 1536 dimensions, not 3" } });
  });
});
