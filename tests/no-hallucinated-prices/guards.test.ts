import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductCard } from "@/components/product-card";
import { claudeParser, openaiParser } from "@/lib/llm-parsers";
import { QueryFiltersSchema, SYSTEM_PROMPT } from "@/lib/query-filters";
import { parseQuery } from "@/lib/query-parser";
import { parseQueryWithRules } from "@/lib/rule-parser";
import { rowToResult, type ProductRow } from "@/lib/search";
import { ProductResultSchema } from "@/lib/search-response";
import type { SeedProduct } from "@/lib/seed";
import { amounts, catalog, usd } from "./catalog";

const toRow = (p: SeedProduct): ProductRow => ({
  id: p.id,
  name: p.name,
  brand: p.brand,
  category: p.category,
  description: p.description,
  dietary: p.dietary,
  priceCents: p.price_cents,
  currency: p.currency,
  stockQty: p.stock_qty,
  score: 0.5,
});

const QUERY = "vegan protein under $40";

describe("the LLM never sees product data", () => {
  it("the system prompt names no product and no catalog price", () => {
    for (const p of catalog) {
      expect(SYSTEM_PROMPT).not.toContain(p.name);
      expect(SYSTEM_PROMPT).not.toContain(usd(p.price_cents));
    }
  });

  it("Claude gets only the system prompt and the shopper's query", async () => {
    const parse = vi.fn(async () => ({ parsed_output: parseQueryWithRules(QUERY) }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;

    await claudeParser(client).parse(QUERY);

    const [params] = parse.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(params.system).toBe(SYSTEM_PROMPT);
    expect(params.messages).toEqual([{ role: "user", content: QUERY }]);
    expect(params).not.toHaveProperty("tools");
  });

  it("OpenAI gets only the system prompt and the shopper's query", async () => {
    const parse = vi.fn(async () => ({ output_parsed: parseQueryWithRules(QUERY) }));
    const client = { responses: { parse } } as unknown as OpenAI;

    await openaiParser(client).parse(QUERY);

    const [params] = parse.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(params.instructions).toBe(SYSTEM_PROMPT);
    expect(params.input).toBe(QUERY);
    expect(params).not.toHaveProperty("tools");
  });
});

describe("the LLM cannot supply prices", () => {
  it("its output schema has search intent only, no product or price fields", () => {
    expect(Object.keys(QueryFiltersSchema.shape).sort()).toEqual([
      "category",
      "dietary",
      "in_stock_only",
      "max_price_usd",
      "min_price_usd",
      "semantic_query",
      "sort",
    ]);
  });

  const rules = parseQueryWithRules(QUERY);
  it.each([
    ["a product list", { ...rules, products: [{ name: "Fake Protein", price: 9.99 }] }],
    ["a price field", { ...rules, price: 9.99 }],
    ["a price per result", { ...rules, prices: { p001: 1 } }],
    ["a negative price bound", { ...rules, max_price_usd: -5 }],
    ["min above max", { ...rules, min_price_usd: 50, max_price_usd: 10 }],
    ["prose instead of filters", "Pea Protein Isolate costs $9.99"],
  ])("rejects an answer with %s and falls back to the rule-based parser", async (_, output) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const parsed = await parseQuery(QUERY, { provider: "claude", parse: async () => output });

    expect(parsed).toEqual({ filters: rules, parser: "rules" });
  });
});

describe("results and cards show only database prices", () => {
  it("every catalog product keeps its DB price, currency and stock in the API result", () => {
    for (const p of catalog) {
      const result = ProductResultSchema.parse(rowToResult(toRow(p)));
      expect(result.price).toEqual({
        cents: p.price_cents,
        currency: p.currency,
        formatted: usd(p.price_cents),
      });
      expect(result.stockQty).toBe(p.stock_qty);
      expect(result.inStock).toBe(p.stock_qty > 0);
    }
  });

  it("the API result has no room for an extra price", () => {
    const result = rowToResult(toRow(catalog[0]));
    expect(ProductResultSchema.safeParse({ ...result, aiPrice: "$1.00" }).success).toBe(false);
    expect(ProductResultSchema.safeParse({ ...result, price: { ...result.price, sale: 100 } }).success).toBe(
      false,
    );
  });

  it("a product card shows exactly one amount, the DB price", () => {
    for (const p of catalog) {
      const html = renderToStaticMarkup(createElement(ProductCard, { product: rowToResult(toRow(p)) }));
      expect(amounts(html)).toEqual([usd(p.price_cents)]);
    }
  });
});
