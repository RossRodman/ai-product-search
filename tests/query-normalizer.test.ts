import { describe, expect, it } from "vitest";
import { normalizeSearchQuery } from "@/lib/query-normalizer";
import { parseQueryWithRules } from "@/lib/rule-parser";

describe("search query normalization", () => {
  it.each([
    ["Protien", "protein"],
    ["veagn protien", "vegan protein"],
    ["plant–based protein", "vegan protein"],
    ["веганський протеїн", "vegan protein"],
    ["рослинний протеін", "vegan protein"],
    ["без глютену", "gluten-free"],
    ["без лактози", "lactose-free"],
    ["магній", "magnesium"],
  ])("normalizes %s", (query, expected) => {
    expect(normalizeSearchQuery(query)).toBe(expected);
  });

  it("normalizes before extracting rule-based filters", () => {
    expect(parseQueryWithRules("veagn protien under $40")).toMatchObject({
      semantic_query: "vegan protein",
      category: "protein",
      dietary: ["vegan"],
      max_price_usd: 40,
    });
  });

  it("gives synonyms the same structured intent", () => {
    expect(parseQueryWithRules("веганський протеїн")).toEqual(parseQueryWithRules("plant based protein"));
  });
});
