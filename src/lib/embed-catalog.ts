import { eq, sql } from "drizzle-orm";
import type { Database } from "./db";
import type { embed as openaiEmbed } from "./embeddings";
import { products } from "./schema";

const BATCH_SIZE = 100;

export async function syncEmbeddings(db: Pick<Database, "select" | "update">, embed: typeof openaiEmbed) {
  const stale = await db
    .select({ id: products.id, text: products.searchText })
    .from(products)
    .where(sql`${products.embeddingHash} is distinct from md5(${products.searchText})`)
    .orderBy(products.id);

  for (let i = 0; i < stale.length; i += BATCH_SIZE) {
    const batch = stale.slice(i, i + BATCH_SIZE);
    const vectors = await embed(batch.map((p) => p.text));

    for (const [j, p] of batch.entries()) {
      await db
        .update(products)
        .set({ embedding: vectors[j], embeddingHash: sql`md5(${p.text})` })
        .where(eq(products.id, p.id));
    }
  }

  return stale.length;
}
