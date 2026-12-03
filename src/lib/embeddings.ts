import OpenAI from "openai";

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMS = 1536;

let client: OpenAI | null = null;

export function embeddingsEnabled(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function embed(texts: string[]): Promise<number[][]> {
  client ??= new OpenAI();
  const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
  return res.data.map((d) => d.embedding);
}

export function toVectorLiteral(v: number[]): string {
  return `[${v.join(",")}]`;
}
