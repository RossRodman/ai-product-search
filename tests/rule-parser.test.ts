import { describe, expect, it } from "vitest";
import { QueryFiltersSchema, type QueryFilters } from "@/lib/query-filters";
import { parseQueryWithRules } from "@/lib/rule-parser";

const cases: [string, Partial<QueryFilters>][] = [
  [
    "vegan protein under $40",
    { category: "protein", dietary: ["vegan"], max_price_usd: 40, min_price_usd: null },
  ],
  ["whey protein below 30", { category: "protein", max_price_usd: 30 }],
  ["protein less than 25 dollars", { category: "protein", max_price_usd: 25 }],
  ["casein up to $45.50", { category: "protein", max_price_usd: 45.5 }],
  ["plant based protein", { category: "protein", dietary: ["vegan"], max_price_usd: null }],
  ["веганський протеїн до 40$", { category: "protein", dietary: ["vegan"], max_price_usd: 40 }],
  ["протеїн дешевше 35", { category: "protein", max_price_usd: 35, sort: "relevance" }],
  ["протеїн не дорожче 50 доларів", { category: "protein", max_price_usd: 50, min_price_usd: null }],
  ["protein bar", { category: "snacks" }],
  ["keto snacks over $5", { category: "snacks", dietary: ["keto"], min_price_usd: 5, max_price_usd: null }],
  ["gluten free cookies at least 3", { category: "snacks", dietary: ["gluten-free"], min_price_usd: 3 }],
  ["батончик без цукру", { category: "snacks", dietary: ["sugar-free"] }],
  ["vitamin d", { category: "vitamins", dietary: [] }],
  ["magnesium from 10 to 20", { category: "vitamins", min_price_usd: 10, max_price_usd: 20 }],
  ["omega 3 between 15 and 25", { category: "vitamins", min_price_usd: 15, max_price_usd: 25 }],
  ["вітаміни від 10 до 30", { category: "vitamins", min_price_usd: 10, max_price_usd: 30 }],
  ["probiotic $20-$30", { category: "vitamins", min_price_usd: 20, max_price_usd: 30 }],
  ["pre-workout without caffeine", { category: "pre-workout" }],
  ["creatine cheapest", { category: "pre-workout", sort: "price_asc" }],
  ["передтренік", { category: "pre-workout" }],
  ["oat milk lactose free", { category: "drinks", dietary: ["lactose-free"] }],
  ["dairy-free coffee", { category: "drinks", dietary: ["lactose-free"] }],
  ["кава органічна", { category: "drinks", dietary: ["organic"] }],
  ["granola no added sugar", { category: "breakfast", dietary: ["sugar-free"] }],
  ["protein pancake mix", { category: "breakfast" }],
  ["гранола на сніданок", { category: "breakfast" }],
  ["almond flour gluten-free", { category: "baking", dietary: ["gluten-free"] }],
  ["non-gmo sweetener", { category: "baking", dietary: ["non-gmo"] }],
  ["natural deodorant vegan", { category: "personal-care", dietary: ["vegan"] }],
  ["зубна паста", { category: "personal-care" }],
  ["premium protein", { category: "protein", sort: "price_desc" }],
  ["найдорожчий протеїн", { category: "protein", sort: "price_desc" }],
  ["cheap organic snacks", { category: "snacks", dietary: ["organic"], sort: "price_asc" }],
  ["vegetarian protein in stock", { category: "protein", dietary: ["vegetarian"], in_stock_only: true }],
  ["vegan protein even out of stock", { dietary: ["vegan"], in_stock_only: false }],
  [
    "something healthy",
    { category: null, dietary: [], min_price_usd: null, max_price_usd: null, sort: "relevance" },
  ],
];

describe("rule-based parser", () => {
  it.each(cases)("%s", (query, expected) => {
    const filters = parseQueryWithRules(query);

    expect(filters).toMatchObject(expected);
    expect(QueryFiltersSchema.safeParse(filters).success).toBe(true);
  });

  it("covers at least 30 queries", () => {
    expect(cases.length).toBeGreaterThanOrEqual(30);
  });

  it("keeps the product words in semantic_query and drops price and stock words", () => {
    expect(parseQueryWithRules("Vegan protein under $40, in stock").semantic_query).toBe("vegan protein");
    expect(parseQueryWithRules("вітаміни від 10 до 30 доларів").semantic_query).toBe("вітаміни");
    expect(parseQueryWithRules("cheapest creatine").semantic_query).toBe("creatine");
  });

  it("orders a reversed range", () => {
    expect(parseQueryWithRules("protein from 40 to 20")).toMatchObject({
      min_price_usd: 20,
      max_price_usd: 40,
    });
  });
});
