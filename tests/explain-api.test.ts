import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/explain/route";
import { ExplainResponseSchema } from "@/lib/explanation";
import { explainSearch } from "@/lib/explanation-service";

vi.mock("@/lib/explanation-service", () => ({ explainSearch: vi.fn() }));

const explanation = {
  summary: "Both results are vegan protein powders.",
  picks: [{ id: "p001", reason: "Pea protein isolate." }],
};

let ip = 0;
const request = (body: unknown, from = `10.3.0.${++ip}`) =>
  POST(
    new Request("http://localhost/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": from },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("POST /api/explain", () => {
  let info: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.mocked(explainSearch).mockResolvedValue({ explanation, cached: false });
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("returns the explanation contract and logs one line", async () => {
    const res = await request({ query: " vegan protein ", ids: ["p001", "p002"] });

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(ExplainResponseSchema.parse(await res.json())).toEqual({ explanation, cached: false });
    expect(explainSearch).toHaveBeenCalledWith("vegan protein", ["p001", "p002"]);
    expect(JSON.parse(info.mock.calls[0][0] as string)).toMatchObject({
      event: "explain",
      status: 200,
      ids: 2,
      cached: false,
      explained: true,
    });
  });

  it("returns a null explanation when there is none", async () => {
    vi.mocked(explainSearch).mockResolvedValue({ explanation: null, cached: false });

    const res = await request({ query: "vegan protein", ids: ["p001"] });

    expect(ExplainResponseSchema.parse(await res.json())).toEqual({ explanation: null, cached: false });
  });

  it.each([
    ["not JSON", "{"],
    ["no ids", { query: "vegan protein", ids: [] }],
    ["a blank query", { query: "  ", ids: ["p001"] }],
    ["a query over 200 characters", { query: "a".repeat(201), ids: ["p001"] }],
    ["an id that is not a product id", { query: "vegan protein", ids: ["drop table"] }],
    ["duplicate ids", { query: "vegan protein", ids: ["p001", "p001"] }],
    [
      "more than 10 ids",
      { query: "vegan protein", ids: Array.from({ length: 11 }, (_, i) => `p0${10 + i}`) },
    ],
    ["prices from the client", { query: "vegan protein", ids: ["p001"], prices: { p001: 1 } }],
  ])("returns 400 for %s", async (_, body) => {
    const res = await request(body);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
    expect(explainSearch).not.toHaveBeenCalled();
  });

  it("limits each IP to 10 requests a minute", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++)
      statuses.push((await request({ query: "q", ids: ["p001"] }, "10.3.9.9")).status);

    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("hides internal errors", async () => {
    vi.mocked(explainSearch).mockRejectedValue(new Error("connection refused"));

    const res = await request({ query: "vegan protein", ids: ["p001"] });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Explanation failed" });
  });
});
