import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDb, getPool } from "../src/lib/db";
import { SeedCatalogSchema, seedCatalog } from "../src/lib/seed";

async function main() {
  const file = join(process.cwd(), "data", "products.json");
  const parsed = SeedCatalogSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));

  if (!parsed.success) {
    console.error(`Invalid ${file}:`);
    for (const issue of parsed.error.issues) console.error(`  [${issue.path.join(".")}] ${issue.message}`);
    process.exit(1);
  }

  const { upserted, removed } = await seedCatalog(getDb(), parsed.data);
  console.log(`Seeded ${upserted} products${removed ? `, removed ${removed} not in the catalog` : ""}`);
  await getPool().end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
