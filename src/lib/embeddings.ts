import OpenAI from "openai";

const EMBEDDING_MODEL = "text-embedding-3-small";

let client: OpenAI | null = null;

export function embeddingsEnabled(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function embed(texts: string[]): Promise<number[][]> {
  client ??= new OpenAI();
  const res = await client.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
  return res.data.map((d) => d.embedding);
}
