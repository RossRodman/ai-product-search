import { getLlmParser, type LlmProvider } from "./llm-parsers";
import { QueryFiltersSchema, type QueryFilters } from "./query-filters";
import { parseQueryWithRules } from "./rule-parser";

export type ParsedQuery = { filters: QueryFilters; parser: LlmProvider | "rules" };

export async function parseQuery(query: string, llm = getLlmParser()): Promise<ParsedQuery> {
  if (!llm) return { filters: parseQueryWithRules(query), parser: "rules" };

  try {
    return { filters: QueryFiltersSchema.parse(await llm.parse(query)), parser: llm.provider };
  } catch (err) {
    console.warn(
      `${llm.provider} query parsing failed, using the rule-based parser:`,
      (err as Error).message,
    );
    return { filters: parseQueryWithRules(query), parser: "rules" };
  }
}
