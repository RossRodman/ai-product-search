import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CATEGORIES, DIETARY_TAGS, SORT_OPTIONS } from "./catalog";

/**
 * What the LLM is allowed to return: search *intent* only.
 * There is deliberately no field for product names, prices or stock of
 * specific products. Those come from the database, never from the model.
 */
export const QueryFiltersSchema = z
  .object({
    semantic_query: z
      .string()
      .describe("The product being looked for, in English, without price/stock words. Fix typos, expand synonyms."),
    category: z.enum(CATEGORIES).nullable(),
    dietary: z.array(z.enum(DIETARY_TAGS)),
    min_price_usd: z.number().nullable(),
    max_price_usd: z.number().nullable(),
    in_stock_only: z.boolean(),
    sort: z.enum(SORT_OPTIONS),
  })
  .strict();

export type QueryFilters = z.infer<typeof QueryFiltersSchema>;

const SYSTEM_PROMPT = `You convert a shopper's search query for a health-food and supplements store into structured filters.

- The query may be in any language and may contain typos or slang; always write semantic_query in English.
- Only set category or dietary when the query clearly implies them ("plant-based" means vegan, "no sugar" means sugar-free).
- Prices are in USD. "under $40" sets max_price_usd to 40; "from 20 to 30" sets both bounds. Leave both null when no price is mentioned.
- in_stock_only is true unless the shopper says they don't mind out-of-stock items.
- sort is "price_asc" for "cheapest", "price_desc" for "most expensive / premium", otherwise "relevance".
- You never see products and must not describe or price them.`;

let client: Anthropic | null = null;

export async function parseQueryWithClaude(query: string): Promise<QueryFilters> {
  client ??= new Anthropic();
  const response = await client.beta.messages.parse({
    model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
    max_tokens: 2048,
    // If a safety classifier declines, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: query }],
    output_config: {
      effort: "low", // simple extraction: keep latency and cost down
      format: betaZodOutputFormat(QueryFiltersSchema),
    },
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`Query parsing failed (stop_reason: ${response.stop_reason})`);
  }
  return response.parsed_output;
}

/**
 * No-LLM fallback: used when Claude is unavailable, and in tests.
 * Catches the most common patterns only.
 */
export function parseQueryHeuristic(query: string): QueryFilters {
  const q = query.toLowerCase();
  const num = (re: RegExp) => {
    const m = q.match(re);
    return m ? Number(m[1].replace(",", ".")) : null;
  };

  const max = num(/(?:under|below|less than|до|дешевше|<)\s*\$?\s*(\d+(?:[.,]\d+)?)/);
  const min = num(/(?:over|above|more than|від|>)\s*\$?\s*(\d+(?:[.,]\d+)?)/);
  const dietary = DIETARY_TAGS.filter((t) => q.includes(t) || q.includes(t.replace("-", " ")));
  if (/plant[- ]based|веган/.test(q) && !dietary.includes("vegan")) dietary.push("vegan");
  const category = CATEGORIES.find((c) => q.includes(c)) ?? null;

  const semantic = q
    .replace(/(?:under|below|less than|over|above|more than|до|від)\s*\$?\s*\d+(?:[.,]\d+)?\s*\$?/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    semantic_query: semantic || q,
    category,
    dietary,
    min_price_usd: min,
    max_price_usd: max,
    in_stock_only: true,
    sort: /cheap|дешев/.test(q) ? "price_asc" : "relevance",
  };
}

export async function parseQuery(query: string): Promise<{ filters: QueryFilters; parser: "claude" | "heuristic" }> {
  try {
    return { filters: await parseQueryWithClaude(query), parser: "claude" };
  } catch (err) {
    console.warn("Claude query parsing unavailable, using heuristic parser:", (err as Error).message);
    return { filters: parseQueryHeuristic(query), parser: "heuristic" };
  }
}
