import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/catalog";
import { SeedCatalogSchema, toProductRow, type SeedProduct } from "@/lib/seed";

const raw: unknown = JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8"));

const valid: SeedProduct = {
  id: "p001",
  name: "Pea Protein Isolate (Vanilla)",
  brand: "GreenRoot",
  category: "protein",
  description: "Plant protein powder",
  tags: ["protein powder"],
  dietary: ["vegan"],
  price_cents: 3499,
  currency: "USD",
  stock_qty: 10,
};

const issuesFor = (items: unknown) => {
  const result = SeedCatalogSchema.safeParse(items);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe("data/products.json", () => {
  const catalog = SeedCatalogSchema.parse(raw);

  it("has 200 valid products", () => {
    expect(catalog).toHaveLength(200);
  });

  it("covers every category", () => {
    expect(new Set(catalog.map((p) => p.category))).toEqual(new Set(CATEGORIES));
  });

  it("has products both in and out of stock", () => {
    expect(catalog.some((p) => p.stock_qty === 0)).toBe(true);
    expect(catalog.some((p) => p.stock_qty > 0)).toBe(true);
  });

  it("has matches for the headline query", () => {
    const matches = catalog.filter(
      (p) =>
        p.category === "protein" && p.dietary.includes("vegan") && p.price_cents <= 4000 && p.stock_qty > 0,
    );
    expect(matches.length).toBeGreaterThan(0);
  });
});

describe("SeedCatalogSchema", () => {
  it("accepts a valid product", () => {
    expect(issuesFor([valid])).toEqual([]);
  });

  it.each([
    ["negative price", { price_cents: -100 }],
    ["fractional cents", { price_cents: 34.99 }],
    ["unknown category", { category: "electronics" }],
    ["unknown dietary tag", { dietary: ["paleo"] }],
    ["negative stock", { stock_qty: -1 }],
    ["other currency", { currency: "EUR" }],
    ["bad id", { id: "42" }],
    ["empty name", { name: " " }],
  ])("rejects %s", (_, patch) => {
    expect(issuesFor([{ ...valid, ...patch }]).length).toBeGreaterThan(0);
  });

  it("rejects unknown fields", () => {
    expect(issuesFor([{ ...valid, price: 9.99 }]).length).toBeGreaterThan(0);
  });

  it("rejects duplicate ids and names", () => {
    expect(issuesFor([valid, { ...valid, name: "Other" }])).toContain("Duplicate id: p001");
    expect(issuesFor([valid, { ...valid, id: "p002" }])).toContain(
      "Duplicate name: Pea Protein Isolate (Vanilla)",
    );
  });

  it("rejects an empty catalog", () => {
    expect(issuesFor([]).length).toBeGreaterThan(0);
  });
});

describe("toProductRow", () => {
  it("copies price and stock unchanged and builds search text", () => {
    const row = toProductRow(valid);
    expect(row.priceCents).toBe(3499);
    expect(row.stockQty).toBe(10);
    expect(row.searchText).toContain("Pea Protein Isolate");
    expect(row.searchText).toContain("vegan");
  });
});
