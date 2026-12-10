import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { QueryFiltersSchema, SYSTEM_PROMPT } from "./query-filters";

export const LLM_PROVIDERS = ["claude", "openai"] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export type LlmTask = { name: string; system: string; schema: z.ZodType };

export type Llm = {
  provider: LlmProvider;
  ask: (task: LlmTask, input: string) => Promise<unknown>;
};

export type LlmParser = {
  provider: LlmProvider;
  parse: (query: string) => Promise<unknown>;
};

export function claudeLlm(client?: Anthropic): Llm {
  return {
    provider: "claude",
    async ask({ system, schema }, input) {
      client ??= new Anthropic();
      const response = await client.beta.messages.parse({
        model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
        max_tokens: 2048,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system,
        messages: [{ role: "user", content: input }],
        output_config: {
          effort: "low",
          format: betaZodOutputFormat(schema),
        },
      });
      return response.parsed_output;
    },
  };
}

export function openaiLlm(client?: OpenAI): Llm {
  return {
    provider: "openai",
    async ask({ name, system, schema }, input) {
      client ??= new OpenAI();
      const response = await client.responses.parse({
        model: process.env.OPENAI_MODEL || "gpt-5-mini",
        instructions: system,
        input,
        text: { format: zodTextFormat(schema, name) },
      });
      return response.output_parsed;
    },
  };
}

const QUERY_TASK: LlmTask = { name: "query_filters", system: SYSTEM_PROMPT, schema: QueryFiltersSchema };

const toParser = (llm: Llm): LlmParser => ({
  provider: llm.provider,
  parse: (query) => llm.ask(QUERY_TASK, query),
});

export const claudeParser = (client?: Anthropic) => toParser(claudeLlm(client));
export const openaiParser = (client?: OpenAI) => toParser(openaiLlm(client));

const llms: Record<LlmProvider, Llm> = { claude: claudeLlm(), openai: openaiLlm() };

export function getLlm(provider = process.env.LLM_PROVIDER || "claude"): Llm | null {
  if (provider === "rules") return null;
  if (!LLM_PROVIDERS.includes(provider as LlmProvider)) {
    throw new Error(`LLM_PROVIDER must be one of ${LLM_PROVIDERS.join(", ")} or rules, got "${provider}"`);
  }
  return llms[provider as LlmProvider];
}

export function getLlmParser(provider?: string): LlmParser | null {
  const llm = getLlm(provider);
  return llm && toParser(llm);
}
