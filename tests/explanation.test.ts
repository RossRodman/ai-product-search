import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import {
  EXPLAIN_PROMPT,
  explainResults,
  mentionsPrice,
  stripPrices,
  validateExplanation,
  type ExplainProduct,
} from "@/lib/explanation";
import { claudeLlm, type Llm } from "@/lib/llm-parsers";

const products: ExplainProduct[] = [
  {
    id: "p001",
    name: "Pea Protein Isolate (Vanilla)",
    brand: "GreenRoot",
    category: "protein",
    dietary: ["vegan"],
    description: "Vegan protein powder, 25 g per serving.",
    inStock: true,
  },
  {
    id: "p002",
    name: "Hemp Protein Powder (Salted Caramel)",
    brand: "Vitalis",
    category: "protein",
    dietary: ["vegan", "gluten-free"],
    description: "Hemp protein with fibre.",
    inStock: true,
  },
];
const ids = products.map((p) => p.id);

const good = {
  summary: "Both results are vegan protein powders.",
  picks: [
    { id: "p001", reason: "Pea protein isolate with 25 g of protein per serving." },
    { id: "p002", reason: "Hemp protein that is also gluten-free." },
  ],
};

const fakeLlm = (answer: () => unknown) => {
  const ask = vi.fn(async () => answer());
  return { llm: { provider: "claude", ask } satisfies Llm, ask };
};

describe("mentionsPrice", () => {
  it.each([
    "Only $34.99 for a big tub",
    "costs 34.99",
    "It is 12,50 a pack",
    "under 40 dollars",
    "around 30 USD",
    "The cheapest option here",
    "A more expensive choice with better taste",
    "Great value on sale this week",
    "Affordable and vegan",
    "A budget pick",
    "Its price is fair",
    "€5 cheaper than the rest",
    "Коштує 300 грн",
    "Найдешевший варіант",
    "до 40 доларів",
    "ціна нижча за інші",
  ])("flags %j", (text) => {
    expect(mentionsPrice(text)).toBe(true);
  });

  it.each([
    "Pea protein isolate with 25 g of protein per serving",
    "Omega 3 with 1000 mg EPA",
    "Vitamin D3 2,000 IU softgels",
    "A 2.5 kg tub of whey",
    "Vegan, gluten-free and in stock",
    "Веганський протеїн з горохового ізоляту",
    "Low in sugar, good after a workout",
  ])("allows %j", (text) => {
    expect(mentionsPrice(text)).toBe(false);
  });
});

describe("stripPrices", () => {
  it.each([
    ["vegan protein under $40", "vegan protein under"],
    ["protein bars for 9.99 dollars", "protein bars for"],
    ["веганський протеїн до 30 доларів", "веганський протеїн до"],
    ["omega 3 between $5 and $10", "omega 3 between and"],
    ["chocolate protein bar", "chocolate protein bar"],
  ])("%j → %j", (query, expected) => {
    expect(stripPrices(query)).toBe(expected);
  });
});

describe("validateExplanation", () => {
  it("accepts picks from the given products without prices", () => {
    expect(validateExplanation(good, ids)).toEqual(good);
  });

  it.each([
    ["a price in the summary", { ...good, summary: "Both are under $40." }],
    ["a price in a reason", { ...good, picks: [{ id: "p001", reason: "Only 34.99 a tub." }] }],
    ["a price comparison", { ...good, picks: [{ id: "p002", reason: "The cheapest one." }] }],
    ["an unknown product", { ...good, picks: [{ id: "p999", reason: "Fake protein." }] }],
    [
      "the same product twice",
      {
        ...good,
        picks: [
          { id: "p001", reason: "Pea protein." },
          { id: "p001", reason: "Again." },
        ],
      },
    ],
    [
      "more than three picks",
      { ...good, picks: ["p001", "p002", "p003", "p004"].map((id) => ({ id, reason: "Fits." })) },
    ],
    ["a price field", { ...good, picks: [{ id: "p001", reason: "Pea protein.", price: 9.99 }] }],
    ["an empty summary", { ...good, summary: "" }],
  ])("rejects %s", (_, raw) => {
    expect(() => validateExplanation(raw, [...ids, "p003", "p004"])).toThrow();
  });
});

describe("explainResults", () => {
  it("sends the request without prices and the products without prices", async () => {
    const { llm, ask } = fakeLlm(() => good);

    expect(await explainResults("vegan protein under $40", products, llm)).toEqual(good);

    const [task, input] = ask.mock.calls[0] as unknown as [{ system: string }, string];
    expect(task.system).toBe(EXPLAIN_PROMPT);
    expect(JSON.parse(input)).toEqual({ request: "vegan protein under", products });
    expect(input).not.toMatch(/price|\$/i);
  });

  it("returns null without asking when there is no LLM or no products", async () => {
    const { llm, ask } = fakeLlm(() => good);

    expect(await explainResults("vegan protein", products, null)).toBeNull();
    expect(await explainResults("vegan protein", [], llm)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });

  it.each([
    ["mentions a price", () => ({ ...good, summary: "Both cost about $30." })],
    ["picks a product it was not given", () => ({ ...good, picks: [{ id: "p777", reason: "Nice." }] })],
    [
      "fails",
      () => {
        throw new Error("overloaded");
      },
    ],
  ])("drops the explanation when the LLM %s", async (_, answer) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { llm } = fakeLlm(answer);

    expect(await explainResults("vegan protein", products, llm)).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it("Claude gets the explanation prompt and the product list as the user message", async () => {
    const parse = vi.fn(async () => ({ parsed_output: good }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;

    await explainResults("vegan protein", products, claudeLlm(client));

    const [params] = parse.mock.calls[0] as unknown as [{ system: string; messages: { content: string }[] }];
    expect(params.system).toBe(EXPLAIN_PROMPT);
    expect(JSON.parse(params.messages[0].content).products.map((p: { id: string }) => p.id)).toEqual(ids);
  });
});
