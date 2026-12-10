import { z } from "zod";
import { getLlm, type LlmTask } from "./llm-parsers";

export const MAX_PICKS = 3;

export const ExplanationSchema = z
  .object({
    summary: z
      .string()
      .min(1)
      .max(400)
      .describe("One or two sentences on how the results match the request. Never mention prices or money."),
    picks: z
      .array(
        z
          .object({
            id: z.string().describe("The id of one of the given products"),
            reason: z.string().min(1).max(200).describe("Why it fits the request, in one short sentence"),
          })
          .strict(),
      )
      .max(MAX_PICKS),
  })
  .strict();

export const ExplainResponseSchema = z
  .object({ explanation: ExplanationSchema.nullable(), cached: z.boolean() })
  .strict();

export type Explanation = z.infer<typeof ExplanationSchema>;
export type ExplainResponse = z.infer<typeof ExplainResponseSchema>;

export type ExplainProduct = {
  id: string;
  name: string;
  brand: string;
  category: string;
  dietary: string[];
  description: string;
  inStock: boolean;
};

export const EXPLAIN_PROMPT = `You explain the results of a product search in a health-food and supplements store.

You get the shopper's request and the products the search found, in ranked order. Products come without prices.
- summary: one or two sentences on how the results match the request.
- picks: up to ${MAX_PICKS} products that fit best, by id, each with one short reason (ingredients, diet, flavour, use).
- Use only the facts given. Refer to products only by the ids you were given.
- Never mention prices, costs, money, currencies, discounts or which product is cheaper or more expensive: you do not know the prices, and the store shows them next to your text.
- Write in the language of the request.`;

const EXPLAIN_TASK: LlmTask = {
  name: "search_explanation",
  system: EXPLAIN_PROMPT,
  schema: ExplanationSchema,
};

const PRICE_TEXT = [
  /[$€£₴¥]/,
  /\d[.,]\d{2}(?!\d)/,
  /\b(usd|eur|uah|dollars?|bucks|cents?|euros?|prices?|priced|pricing|pricey|costs?|costly|cheap(er|est|ly)?|expensive|affordable|budget|bargain|discount(ed|s)?|sale)\b/i,
  /(ціна|ціни|ціну|ціною|ціні|коштує|коштують|вартість|дешев|дорожч|дорогий|знижк|гривн|грн|долар)/i,
];

export const mentionsPrice = (text: string) => PRICE_TEXT.some((pattern) => pattern.test(text));

export const stripPrices = (query: string) =>
  query
    .replace(
      /[$€£₴]\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s?(?:[$€£₴]|usd|dollars?|bucks|eur|грн|гривень|доларів|долара|долари)/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();

export function validateExplanation(raw: unknown, ids: string[]): Explanation {
  const explanation = ExplanationSchema.parse(raw);
  const known = new Set(ids);
  const picked = new Set<string>();
  for (const { id } of explanation.picks) {
    if (!known.has(id)) throw new Error(`Unknown product id ${id}`);
    if (picked.has(id)) throw new Error(`Product ${id} picked twice`);
    picked.add(id);
  }
  for (const text of [explanation.summary, ...explanation.picks.map((p) => p.reason)]) {
    if (mentionsPrice(text)) throw new Error("The explanation mentions a price");
  }
  return explanation;
}

export async function explainResults(
  query: string,
  products: ExplainProduct[],
  llm = getLlm(),
): Promise<Explanation | null> {
  if (!llm || !products.length) return null;

  try {
    const raw = await llm.ask(EXPLAIN_TASK, JSON.stringify({ request: stripPrices(query), products }));
    return validateExplanation(
      raw,
      products.map((p) => p.id),
    );
  } catch (err) {
    console.warn(`${llm.provider} explanation dropped:`, (err as Error).message);
    return null;
  }
}
