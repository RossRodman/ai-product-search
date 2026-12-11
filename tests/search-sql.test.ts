import { describe, expect, it } from "vitest";
import { parseQueryWithRules } from "@/lib/rule-parser";
import { drizzle } from "drizzle-orm/node-postgres";
import { buildSearchQuery } from "@/lib/search";
import * as schema from "@/lib/schema";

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
