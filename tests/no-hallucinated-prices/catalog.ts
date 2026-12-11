import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SeedCatalogSchema } from "@/lib/seed";

export const catalog = SeedCatalogSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "data", "products.json"), "utf8")),
);

export const usd = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

export const amounts = (text: string) => text.match(/\$\d[\d,]*(?:\.\d+)?/g) ?? [];
