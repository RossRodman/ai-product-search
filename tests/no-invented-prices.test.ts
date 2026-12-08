import { describe, expect, it } from "vitest";
import { QueryFiltersSchema } from "@/lib/query-filters";
import { parseQueryWithRules } from "@/lib/rule-parser";
import { drizzle } from "drizzle-orm/node-postgres";
import { buildSearchQuery, rowToResult, type ProductRow } from "@/lib/search";
import * as schema from "@/lib/schema";

describe("AI cannot supply prices", () => {
  it("the LLM output schema has no product or price fields", () => {
    expect(Object.keys(QueryFiltersSchema.shape).sort()).toEqual(
      [
        "category",
        "dietary",
        "in_stock_only",
        "max_price_usd",
        "min_price_usd",
        "semantic_query",
        "sort",
      ].sort(),
    );
  });

  it("rejects extra keys the model might try to add", () => {
    const hallucinated = {
      ...parseQueryWithRules("vegan protein under $40"),
      products: [{ name: "Fake Protein", price: 9.99 }],
    };
    expect(QueryFiltersSchema.safeParse(hallucinated).success).toBe(false);
  });

  it("prices and stock in results come verbatim from the DB row", () => {
    const row: ProductRow = {
      id: "p001",
      name: "Pea Protein Isolate (Vanilla)",
      brand: "GreenRoot",
      category: "protein",
      description: "…",
      dietary: ["vegan"],
      priceCents: 3499,
      currency: "USD",
      stockQty: 0,
      score: 0.9,
    };
    const result = rowToResult(row);
    expect(result.price.cents).toBe(3499);
    expect(result.price.formatted).toBe("$34.99");
    expect(result.inStock).toBe(false);
  });
});

describe("query → filters → SQL", () => {
  it("parses the headline example without an LLM", () => {
    const f = parseQueryWithRules("vegan protein under $40");
    expect(f.max_price_usd).toBe(40);
    expect(f.dietary).toContain("vegan");
    expect(f.category).toBe("protein");
  });

  it("turns the price limit into a parameterised cents filter", () => {
    const f = parseQueryWithRules("vegan protein under $40");
    const db = drizzle.mock({ schema });
    const query = buildSearchQuery(db, f, { embedding: null, rawQuery: "vegan protein under $40" }).toSQL();
    expect(query.sql).toMatch(/"products"\."price_cents" <= \$\d+/);
    expect(query.params).toContain(4000);
    expect(query.sql).not.toContain("4000");
  });

  it("uses trigram rank alone without an embedding and RRF with an embedding", () => {
    const f = parseQueryWithRules("vegan protein");
    const db = drizzle.mock({ schema });
    const keyword = buildSearchQuery(db, f, { embedding: null, rawQuery: "vegan protein" }).toSQL();
    const hybrid = buildSearchQuery(db, f, { embedding: [0.1, 0.2], rawQuery: "vegan protein" }).toSQL();

    expect(keyword.sql).not.toContain("<=>");
    expect(keyword.sql).toContain("word_similarity");
    expect(keyword.sql).toContain("row_number() over");
    expect(hybrid.sql).toContain("<=>");
    expect(hybrid.sql.match(/row_number\(\) over/g)).toHaveLength(2);
    expect(hybrid.params).toContain("[0.1,0.2]");
    expect(hybrid.params.filter((value) => value === 60)).toHaveLength(2);
  });
});
