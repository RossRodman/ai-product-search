import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseQueryWithRules } from "@/lib/rule-parser";
import * as schema from "@/lib/schema";
import { buildSearchQuery, rowToResult } from "@/lib/search";
import { SeedCatalogSchema, seedCatalog } from "@/lib/seed";

const url = process.env.DATABASE_URL;
const catalog = SeedCatalogSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8")),
);

const goldenSet: { query: string; relevant: string[] }[] = [
  { query: "pea protein", relevant: ["p006", "p014", "p018"] },
  { query: "casein protein", relevant: ["p010", "p016", "p019", "p024"] },
  { query: "hemp protein", relevant: ["p012", "p020"] },
  { query: "seaweed crisps", relevant: ["p028", "p029", "p039"] },
  { query: "keto cookie", relevant: ["p032", "p035", "p038", "p041"] },
  { query: "magnesium glycinate", relevant: ["p052", "p059", "p065", "p075"] },
  { query: "omega 3", relevant: ["p053", "p054", "p055"] },
  { query: "probiotic", relevant: ["p051", "p060", "p070", "p072"] },
  { query: "creatine", relevant: ["p083", "p091", "p097"] },
  { query: "bcaa", relevant: ["p089", "p095", "p098"] },
  { query: "cold brew coffee", relevant: ["p102", "p117", "p119"] },
  { query: "kombucha", relevant: ["p103", "p108", "p115", "p123"] },
  { query: "overnight oats", relevant: ["p127", "p132", "p134", "p135"] },
  { query: "granola", relevant: ["p133", "p140", "p150"] },
  { query: "almond flour", relevant: ["p167", "p168"] },
  { query: "cacao powder", relevant: ["p163", "p170"] },
  { query: "natural deodorant", relevant: ["p176", "p186"] },
  { query: "mineral sunscreen", relevant: ["p179", "p180", "p183", "p185"] },
  { query: "charcoal toothpaste", relevant: ["p190", "p196", "p197", "p200"] },
  { query: "bamboo toothbrush", relevant: ["p177", "p188", "p189", "p198"] },
];

describe.skipIf(!url)("hybrid search", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });

  beforeAll(() => seedCatalog(db, catalog));
  afterAll(() => pool.end());

  it("puts a relevant product in the top 5 for at least 90% of the golden set", async () => {
    let hits = 0;

    for (const { query, relevant } of goldenSet) {
      const filters = parseQueryWithRules(query);
      const rows = await buildSearchQuery(db, filters, { embedding: null, rawQuery: query, limit: 5 });
      if (rows.some((row) => relevant.includes(row.id))) hits += 1;
    }

    expect(hits / goldenSet.length).toBeGreaterThanOrEqual(0.9);
  });

  it.each([
    ["protein", "protien"],
    ["vegan protein", "veagn protien"],
    ["plant based protein", "веганський протеїн"],
  ])("returns the same top 5 for %s and %s", async (canonical, variant) => {
    const search = async (query: string) => {
      const filters = parseQueryWithRules(query);
      return buildSearchQuery(db, filters, { embedding: null, rawQuery: query, limit: 5 });
    };

    const [canonicalRows, variantRows] = await Promise.all([search(canonical), search(variant)]);
    expect(variantRows.map(({ id }) => id)).toEqual(canonicalRows.map(({ id }) => id));
  });

  it("uses reciprocal-rank fusion for vector and trigram results", async () => {
    const queryVector = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0));
    const nearVector = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 0.9 : i === 1 ? 0.1 : 0));
    const farVector = Array.from({ length: 1536 }, (_, i) => (i === 1 ? 1 : 0));

    const rolledBack = db.transaction(async (tx) => {
      await tx.insert(schema.products).values([
        {
          id: "rrf-both",
          name: "Rrfalpha Recovery Drink",
          brand: "Test",
          category: "drinks",
          description: "Rrfalpha recovery",
          priceCents: 1000,
          stockQty: 1,
          searchText: "rrfalpha recovery drink",
          embedding: queryVector,
        },
        {
          id: "rrf-keyword",
          name: "Rrfalpha Rrfbeta Drink",
          brand: "Test",
          category: "drinks",
          description: "Exact text match",
          priceCents: 1000,
          stockQty: 1,
          searchText: "rrfalpha rrfbeta recovery drink",
          embedding: farVector,
        },
        {
          id: "rrf-vector",
          name: "Semantic Recovery Drink",
          brand: "Test",
          category: "drinks",
          description: "Vector match",
          priceCents: 1000,
          stockQty: 1,
          searchText: "semantic recovery drink",
          embedding: nearVector,
        },
      ]);

      const filters = {
        ...parseQueryWithRules("rrfalpha rrfbeta"),
        category: "drinks" as const,
      };
      const rows = await buildSearchQuery(tx, filters, {
        embedding: queryVector,
        rawQuery: "rrfalpha rrfbeta",
        limit: 3,
      });
      const results = rows.map(rowToResult);

      expect(results[0].id).toBe("rrf-both");
      expect(results.every((result) => Number.isFinite(result.score))).toBe(true);
      expect(results.every((result) => result.score > 0)).toBe(true);

      tx.rollback();
    });

    await expect(rolledBack).rejects.toThrow(TransactionRollbackError);
  });
});
