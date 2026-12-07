import { z } from "zod";
import { CATEGORIES, DIETARY_TAGS, SORT_OPTIONS } from "./catalog";

export const QueryFiltersSchema = z
  .object({
    semantic_query: z
      .string()
      .describe(
        "The product being looked for, in English, without price/stock words. Fix typos, expand synonyms.",
      ),
    category: z.enum(CATEGORIES).nullable(),
    dietary: z.array(z.enum(DIETARY_TAGS)),
    min_price_usd: z.number().nullable(),
    max_price_usd: z.number().nullable(),
    in_stock_only: z.boolean(),
    sort: z.enum(SORT_OPTIONS),
  })
  .strict()
  .refine(
    ({ min_price_usd: min, max_price_usd: max }) =>
      (min ?? 0) >= 0 && (max ?? 0) >= 0 && (min == null || max == null || min <= max),
    "Prices must be non-negative and min_price_usd must not exceed max_price_usd",
  );

export type QueryFilters = z.infer<typeof QueryFiltersSchema>;

export const SYSTEM_PROMPT = `You convert a shopper's search query for a health-food and supplements store into structured filters.

- The query may be in any language and may contain typos or slang; always write semantic_query in English.
- Only set category or dietary when the query clearly implies them ("plant-based" means vegan, "no sugar" means sugar-free).
- Prices are in USD. "under $40" sets max_price_usd to 40; "from 20 to 30" sets both bounds. Leave both null when no price is mentioned.
- in_stock_only is true unless the shopper says they don't mind out-of-stock items.
- sort is "price_asc" for "cheapest", "price_desc" for "most expensive / premium", otherwise "relevance".
- You never see products and must not describe or price them.`;
