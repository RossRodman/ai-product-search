import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/explain/route";
import { getDb, getPool } from "@/lib/db";
import { ExplainResponseSchema } from "@/lib/explanation";
import { seedCatalog } from "@/lib/seed";
import { amounts, catalog, usd } from "./catalog";

const llm = vi.hoisted(() => ({ inputs: [] as string[], answer: (ids: string[]): unknown => ids }));

const honest = (ids: string[]) => ({
  summary: "These match the request.",
  picks: ids.slice(0, 2).map((id) => ({ id, reason: "Fits the request." })),
});

vi.mock("@/lib/llm-parsers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm-parsers")>()),
  getLlm: () => ({
    provider: "claude",
    ask: async (_task: unknown, input: string) => {
      llm.inputs.push(input);
      return llm.answer(JSON.parse(input).products.map((p: { id: string }) => p.id));
    },
  }),
}));

const url = process.env.DATABASE_URL;

let ip = 0;
async function explain(query: string, ids: string[]) {
  const res = await POST(
    new Request("http://localhost/api/explain", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": `10.4.${Math.floor(ip / 250)}.${ip++ % 250}`,
      },
      body: JSON.stringify({ query, ids }),
    }),
  );
  expect(res.status).toBe(200);
  const text = await res.text();
  expect(amounts(text)).toEqual([]);
  return ExplainResponseSchema.parse(JSON.parse(text));
}

describe.skipIf(!url)("the AI explanation never carries a price", () => {
  beforeAll(() => seedCatalog(getDb(), catalog));
  beforeEach(() => {
    llm.inputs = [];
    llm.answer = honest;
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterAll(() => getPool().end());

  it("the LLM gets no price for any product in the catalog", async () => {
    for (let i = 0; i < catalog.length; i += 10) {
      const batch = catalog.slice(i, i + 10);
      await explain(
        `catalog batch ${i} under $40`,
        batch.map((p) => p.id),
      );

      const input = llm.inputs.at(-1)!;
      expect(amounts(input)).toEqual([]);
      expect(input).not.toMatch(/price|cents/i);
      for (const p of batch) {
        expect(input).toContain(p.name);
        expect(input).not.toContain(usd(p.price_cents).slice(1));
        expect(input).not.toContain(String(p.price_cents));
      }
    }
    expect(llm.inputs).toHaveLength(catalog.length / 10);
  });

  it("returns only ids and reasons, so the UI takes prices from the search results", async () => {
    const ids = catalog.slice(0, 5).map((p) => p.id);

    const { explanation, cached } = await explain("vegan protein", ids);

    expect(cached).toBe(false);
    expect(explanation?.picks.map((p) => p.id)).toEqual(ids.slice(0, 2));
    expect(Object.keys(explanation!.picks[0]).sort()).toEqual(["id", "reason"]);
    expect((await explain("Vegan  PROTEIN", ids)).cached).toBe(true);
    expect(llm.inputs).toHaveLength(1);
  });

  it.each([
    ["a price in the summary", () => ({ summary: "All under $40.", picks: [] })],
    [
      "a price in a reason",
      (ids: string[]) => ({ summary: "Good.", picks: [{ id: ids[0], reason: "Just 19.99" }] }),
    ],
    [
      "a price comparison",
      (ids: string[]) => ({ summary: "Good.", picks: [{ id: ids[0], reason: "Cheapest here." }] }),
    ],
    ["a product it was not given", () => ({ summary: "Good.", picks: [{ id: "p999", reason: "Fake." }] })],
  ])("drops an answer with %s", async (_, answer) => {
    llm.answer = answer;
    const ids = catalog.slice(10, 13).map((p) => p.id);

    expect((await explain(`hostile ${_}`, ids)).explanation).toBeNull();
  });
});
