import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { QueryFiltersSchema, SYSTEM_PROMPT } from "./query-filters";

export const LLM_PROVIDERS = ["claude", "openai"] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export type LlmParser = {
  provider: LlmProvider;
  parse: (query: string) => Promise<unknown>;
};

export function claudeParser(client?: Anthropic): LlmParser {
  return {
    provider: "claude",
    async parse(query) {
      client ??= new Anthropic();
      const response = await client.beta.messages.parse({
        model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
        max_tokens: 2048,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: query }],
        output_config: {
          effort: "low",
          format: betaZodOutputFormat(QueryFiltersSchema),
        },
      });
      return response.parsed_output;
    },
  };
}

export function openaiParser(client?: OpenAI): LlmParser {
  return {
    provider: "openai",
    async parse(query) {
      client ??= new OpenAI();
      const response = await client.responses.parse({
        model: process.env.OPENAI_MODEL || "gpt-5-mini",
        instructions: SYSTEM_PROMPT,
        input: query,
        text: { format: zodTextFormat(QueryFiltersSchema, "query_filters") },
      });
      return response.output_parsed;
    },
  };
}

const parsers: Record<LlmProvider, LlmParser> = { claude: claudeParser(), openai: openaiParser() };

export function getLlmParser(provider = process.env.LLM_PROVIDER || "claude"): LlmParser | null {
  if (provider === "rules") return null;
  if (!LLM_PROVIDERS.includes(provider as LlmProvider)) {
    throw new Error(`LLM_PROVIDER must be one of ${LLM_PROVIDERS.join(", ")} or rules, got "${provider}"`);
  }
  return parsers[provider as LlmProvider];
}
