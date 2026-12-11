import { z } from "zod";
import { LLM_PROVIDERS } from "./llm-parsers";
import { QueryFiltersSchema } from "./query-filters";

export const ProductResultSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    brand: z.string(),
    category: z.string(),
    description: z.string(),
    dietary: z.array(z.string()),
    price: z
      .object({ cents: z.number().int().nonnegative(), currency: z.string(), formatted: z.string() })
      .strict(),
    inStock: z.boolean(),
    stockQty: z.number().int().nonnegative(),
    score: z.number(),
  })
  .strict();

export const SearchResponseSchema = z
  .object({
    query: z.string(),
    filters: QueryFiltersSchema,
    parser: z.enum([...LLM_PROVIDERS, "rules", "user"]),
    cached: z.boolean(),
    mode: z.enum(["hybrid", "keyword"]),
    results: z.array(ProductResultSchema),
  })
  .strict();

export type ProductResult = z.infer<typeof ProductResultSchema>;
export type SearchResponse = z.infer<typeof SearchResponseSchema>;
