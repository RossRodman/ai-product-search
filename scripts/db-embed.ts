import "dotenv/config";
import { syncEmbeddings } from "../src/lib/embed-catalog";
import { getDb, getPool } from "../src/lib/db";
import { embed, embeddingsEnabled } from "../src/lib/embeddings";

async function main() {
  if (!embeddingsEnabled()) {
    console.log("OPENAI_API_KEY is not set, skipping embeddings (search falls back to keywords)");
    return;
  }

  const embedded = await syncEmbeddings(getDb(), embed);
  console.log(embedded ? `Embedded ${embedded} new or changed products` : "All embeddings are up to date");
  await getPool().end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
