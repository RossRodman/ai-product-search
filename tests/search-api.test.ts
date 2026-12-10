import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/search/route";
import { SearchResponseSchema, type SearchResponse } from "@/lib/search-response";
import { searchProducts } from "@/lib/search-service";

vi.mock("@/lib/search-service", () => ({ searchProducts: vi.fn() }));

const response: SearchResponse = {
  query: "vegan protein under $40",
  filters: {
    semantic_query: "vegan protein",
    category: "protein",
    dietary: ["vegan"],
    min_price_usd: null,
    max_price_usd: 40,
    in_stock_only: true,
    sort: "relevance",
  },
  parser: "claude",
  cached: false,
  mode: "keyword",
  results: [
    {
      id: "p001",
      name: "Pea Protein Isolate (Vanilla)",
      brand: "GreenRoot",
      category: "protein",
      description: "Vegan protein powder",
      dietary: ["vegan"],
      price: { cents: 3499, currency: "USD", formatted: "$34.99" },
      inStock: true,
      stockQty: 5,
      score: 0.03,
    },
  ],
};

let ip = 0;
const request = (q: string | null, from = `10.0.0.${++ip}`, filters?: string) =>
  GET(
    new Request(
      `http://localhost/api/search?${new URLSearchParams({ ...(q === null ? {} : { q }), ...(filters === undefined ? {} : { filters }) })}`,
      {
        headers: { "x-forwarded-for": `${from}, 172.16.0.1` },
      },
    ),
  );

describe("GET /api/search", () => {
  let info: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(searchProducts).mockResolvedValue(response);
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("returns 200 with the search response contract and no-store caching", async () => {
    const res = await request("  vegan protein under $40  ");

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-ratelimit-limit")).toBe("30");
    expect(res.headers.get("x-ratelimit-remaining")).toBe("29");
    expect(SearchResponseSchema.parse(await res.json())).toEqual(response);
    expect(searchProducts).toHaveBeenCalledWith("vegan protein under $40", undefined);
  });

  it("passes filters edited in the UI to the search instead of parsing the query", async () => {
    const edited = { ...response.filters, dietary: [], max_price_usd: 20 };

    const res = await request("vegan protein under $40", undefined, JSON.stringify(edited));

    expect(res.status).toBe(200);
    expect(searchProducts).toHaveBeenCalledWith("vegan protein under $40", edited);
  });

  it.each([
    ["not JSON", "{oops"],
    ["an unknown category", JSON.stringify({ ...response.filters, category: "cars" })],
    ["min above max", JSON.stringify({ ...response.filters, min_price_usd: 50, max_price_usd: 10 })],
    ["extra fields", JSON.stringify({ ...response.filters, price: 1 })],
  ])("returns 400 when filters are %s", async (_, filters) => {
    const res = await request("protein", undefined, filters);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid filters" });
    expect(searchProducts).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", null, "Missing ?q="],
    ["blank", "   ", "Missing ?q="],
    ["too long", "a".repeat(201), "Query too long (max 200 characters)"],
  ])("returns 400 when q is %s", async (_, q, error) => {
    const res = await request(q);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(searchProducts).not.toHaveBeenCalled();
  });

  it("accepts a query of exactly 200 characters", async () => {
    expect((await request("a".repeat(200))).status).toBe(200);
  });

  it("returns 429 with Retry-After after 30 requests a minute from one IP, without searching", async () => {
    for (let i = 0; i < 30; i++) expect((await request("protein", "192.168.1.1")).status).toBe(200);
    vi.mocked(searchProducts).mockClear();

    const res = await request("protein", "192.168.1.1");

    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(res.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(await res.json()).toEqual({ error: "Too many requests, try again later" });
    expect(searchProducts).not.toHaveBeenCalled();
    expect((await request("protein", "192.168.1.2")).status).toBe(200);
  });

  it("returns 500 without leaking error details", async () => {
    vi.mocked(searchProducts).mockRejectedValue(new Error("connect ECONNREFUSED 10.1.2.3:5432"));

    const res = await request("protein");

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Search failed" });
  });

  it("logs one JSON line per request with the outcome but not the IP", async () => {
    await request("vegan protein under $40", "203.0.113.7");

    expect(info).toHaveBeenCalledTimes(1);
    const line = String(info.mock.calls[0][0]);
    expect(JSON.parse(line)).toEqual({
      event: "search",
      status: 200,
      ms: expect.any(Number),
      query: "vegan protein under $40",
      parser: "claude",
      cached: false,
      mode: "keyword",
      results: 1,
    });
    expect(line).not.toContain("203.0.113.7");
  });
});
