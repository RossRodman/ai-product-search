import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/route";
import { getDb, getPool } from "@/lib/db";
import { SearchResponseSchema } from "@/lib/search-response";
import { SeedCatalogSchema, seedCatalog } from "@/lib/seed";

const llm = vi.hoisted(() => ({ calls: 0, fail: false }));

vi.mock("@/lib/llm-parsers", async (importOriginal) => {
  const { parseQueryWithRules } = await import("@/lib/rule-parser");
  return {
    ...(await importOriginal<typeof import("@/lib/llm-parsers")>()),
    getLlmParser: () => ({
      provider: "claude",
      parse: async (query: string) => {
        llm.calls++;
        if (llm.fail) throw new Error("overloaded");
        return parseQueryWithRules(query);
      },
    }),
  };
});

const url = process.env.DATABASE_URL;
const catalog = SeedCatalogSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8")),
);
const byId = new Map(catalog.map((p) => [p.id, p]));

let ip = 0;
async function search(q: string, filters?: object) {
  const params = new URLSearchParams({ q, ...(filters ? { filters: JSON.stringify(filters) } : {}) });
  const res = await GET(
    new Request(`http://localhost/api/search?${params}`, {
      headers: { "x-forwarded-for": `10.1.0.${++ip}` },
    }),
  );
  return { status: res.status, body: SearchResponseSchema.parse(await res.json()) };
}

describe.skipIf(!url)("GET /api/search against the database", () => {
  beforeAll(() => seedCatalog(getDb(), catalog));
  beforeEach(() => {
    llm.calls = 0;
    llm.fail = false;
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterAll(() => getPool().end());

  it("matches the contract, applies the filters and copies prices and stock from the DB", async () => {
    const { status, body } = await search("vegan protein under $40");

    expect(status).toBe(200);
    expect(body.results.length).toBeGreaterThan(0);
    for (const r of body.results) {
      const p = byId.get(r.id)!;
      expect(r.price.cents).toBe(p.price_cents);
      expect(r.stockQty).toBe(p.stock_qty);
      expect(r.price.cents).toBeLessThanOrEqual(4000);
      expect(r.inStock).toBe(true);
      expect(r.dietary).toContain("vegan");
      expect(r.category).toBe("protein");
    }
  });

  it("parses a repeated query once and serves the filters from the cache", async () => {
    const first = await search("Keto snacks over $5");
    const second = await search("  keto   SNACKS over $5 ");

    expect(llm.calls).toBe(1);
    expect(first.body).toMatchObject({ parser: "claude", cached: false });
    expect(second.body).toMatchObject({ parser: "claude", cached: true, filters: first.body.filters });
    expect(second.body.results).toEqual(first.body.results);
  });

  it("does not cache the rule-based fallback, so the LLM is retried next time", async () => {
    llm.fail = true;
    expect((await search("magnesium from 10 to 20")).body).toMatchObject({ parser: "rules", cached: false });

    llm.fail = false;
    expect((await search("magnesium from 10 to 20")).body).toMatchObject({ parser: "claude", cached: false });
    expect(llm.calls).toBe(2);
  });

  it("applies filters edited by the user without calling the LLM", async () => {
    const parsed = (await search("vegan protein under $40")).body;
    llm.calls = 0;

    const { body } = await search("vegan protein under $40", {
      ...parsed.filters,
      dietary: [],
      max_price_usd: 30,
    });

    expect(llm.calls).toBe(0);
    expect(body.parser).toBe("user");
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.every((r) => r.category === "protein" && r.price.cents <= 3000)).toBe(true);
    expect(body.results.some((r) => !r.dietary.includes("vegan"))).toBe(true);
  });

  it("returns an empty result list, not an error, when nothing matches", async () => {
    const { status, body } = await search("vegan protein under $1");

    expect(status).toBe(200);
    expect(body.results).toEqual([]);
  });
});
