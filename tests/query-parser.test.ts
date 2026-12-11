import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claudeParser, getLlmParser, openaiParser, type LlmParser } from "@/lib/llm-parsers";
import type { QueryFilters } from "@/lib/query-filters";
import { parseQuery } from "@/lib/query-parser";

const filters: QueryFilters = {
  semantic_query: "vegan protein powder",
  category: "protein",
  dietary: ["vegan"],
  min_price_usd: null,
  max_price_usd: 40,
  in_stock_only: true,
  sort: "relevance",
};

function fakeFetch(body: unknown) {
  const requests: Record<string, unknown>[] = [];
  const fetch = async (_url: unknown, init?: RequestInit) => {
    requests.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  };
  return { fetch, requests };
}

const claudeMessage = (text: string, stop_reason = "end_turn") => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [{ type: "text", text }],
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

const openaiResponse = (text: string) => ({
  id: "resp_1",
  object: "response",
  created_at: 0,
  status: "completed",
  model: "gpt-5-mini",
  output: [
    {
      type: "message",
      id: "msg_1",
      status: "completed",
      role: "assistant",
      content: [{ type: "output_text", text, annotations: [] }],
    },
  ],
});

const stub = (provider: LlmParser["provider"], parse: LlmParser["parse"]): LlmParser => ({ provider, parse });

describe("parseQuery", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["claude", "openai"] as const)("returns validated filters from %s", async (provider) => {
    await expect(
      parseQuery(
        "vegan protein under $40",
        stub(provider, async () => filters),
      ),
    ).resolves.toEqual({
      filters,
      parser: provider,
    });
  });

  it.each([
    ["the provider fails", async () => Promise.reject(new Error("401 invalid x-api-key"))],
    [
      "the model adds products with prices",
      async () => ({ ...filters, products: [{ name: "Fake", price: 9.99 }] }),
    ],
    ["the category is unknown", async () => ({ ...filters, category: "cars" })],
    ["the price range is inverted", async () => ({ ...filters, min_price_usd: 50, max_price_usd: 10 })],
    ["the price is negative", async () => ({ ...filters, max_price_usd: -5 })],
  ])("falls back to the rules when %s", async (_, parse) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await parseQuery("vegan protein under $40", stub("claude", parse));

    expect(result.parser).toBe("rules");
    expect(result.filters).toMatchObject({ category: "protein", dietary: ["vegan"], max_price_usd: 40 });
  });
});

describe("LLM providers", () => {
  it("Claude: sends the query with the filters JSON schema and returns the parsed output", async () => {
    const { fetch, requests } = fakeFetch(claudeMessage(JSON.stringify(filters)));
    const parser = claudeParser(new Anthropic({ apiKey: "test", fetch }));

    await expect(parser.parse("vegan protein under $40")).resolves.toEqual(filters);
    const [request] = requests as [
      { messages: unknown; output_config: { format: { type: string; schema: { properties: object } } } },
    ];
    expect(request.messages).toEqual([{ role: "user", content: "vegan protein under $40" }]);
    expect(request.output_config.format.type).toBe("json_schema");
    expect(Object.keys(request.output_config.format.schema.properties).sort()).toEqual(
      Object.keys(filters).sort(),
    );
  });

  it("Claude: a refusal makes parseQuery fall back to the rules", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fetch } = fakeFetch(claudeMessage("I can't help with that.", "refusal"));

    const result = await parseQuery(
      "vegan protein under $40",
      claudeParser(new Anthropic({ apiKey: "test", fetch })),
    );

    expect(result.parser).toBe("rules");
  });

  it("OpenAI: sends the query with the filters JSON schema and returns the parsed output", async () => {
    const { fetch, requests } = fakeFetch(openaiResponse(JSON.stringify(filters)));
    const parser = openaiParser(new OpenAI({ apiKey: "test", fetch }));

    await expect(parser.parse("vegan protein under $40")).resolves.toEqual(filters);
    const [request] = requests as [
      { input: string; text: { format: { type: string; strict: boolean; schema: { properties: object } } } },
    ];
    expect(request.input).toBe("vegan protein under $40");
    expect(request.text.format).toMatchObject({ type: "json_schema", strict: true });
    expect(Object.keys(request.text.format.schema.properties).sort()).toEqual(Object.keys(filters).sort());
  });

  it("picks the provider from LLM_PROVIDER and rejects unknown ones", () => {
    expect(getLlmParser("claude")?.provider).toBe("claude");
    expect(getLlmParser("openai")?.provider).toBe("openai");
    expect(getLlmParser("rules")).toBeNull();
    expect(() => getLlmParser("gemini")).toThrow(/LLM_PROVIDER/);
  });
});
