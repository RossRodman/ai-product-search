/**
 * Requirement: the AI never invents a price.
 *
 * The guarantee is structural: the LLM returns only search intent
 * (QueryFiltersSchema), and every price in the response is copied from a DB row.
 */
import { describe, expect, it } from "vitest";
import { QueryFiltersSchema, parseQueryHeuristic } from "@/lib/query-parser";
import { buildSearchSql, rowToResult, type ProductRow } from "@/lib/search";

describe("AI cannot supply prices", () => {
  it("the LLM output schema has no product or price fields", () => {
    expect(Object.keys(QueryFiltersSchema.shape).sort()).toEqual(
      ["category", "dietary", "in_stock_only", "max_price_usd", "min_price_usd", "semantic_query", "sort"].sort(),
    );
  });

  it("rejects extra keys the model might try to add", () => {
    const hallucinated = {
      ...parseQueryHeuristic("vegan protein under $40"),
      products: [{ name: "Fake Protein", price: 9.99 }],
    };
    expect(QueryFiltersSchema.safeParse(hallucinated).success).toBe(false);
  });

  it("prices and stock in results come verbatim from the DB row", () => {
    const row: ProductRow = {
      id: "p001", name: "Pea Protein Isolate (Vanilla)", brand: "GreenRoot", category: "protein",
      description: "…", dietary: ["vegan"], price_cents: 3499, currency: "USD", stock_qty: 0, score: 0.9,
    };
    const result = rowToResult(row);
    expect(result.price.cents).toBe(3499);
    expect(result.price.formatted).toBe("$34.99");
    expect(result.inStock).toBe(false);
  });
});

describe("query → filters → SQL", () => {
  it("parses the headline example without an LLM", () => {
    const f = parseQueryHeuristic("vegan protein under $40");
    expect(f.max_price_usd).toBe(40);
    expect(f.dietary).toContain("vegan");
    expect(f.category).toBe("protein");
  });

  it("turns the price limit into a parameterised cents filter", () => {
    const f = parseQueryHeuristic("vegan protein under $40");
    const sql = buildSearchSql(f, { embedding: null, rawQuery: "vegan protein under $40" });
    expect(sql.text).toMatch(/price_cents <= \$\d+/);
    expect(sql.values).toContain(4000);
    expect(sql.text).not.toContain("4000"); // user input never concatenated into SQL
  });
});
