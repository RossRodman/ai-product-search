import { notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { CATEGORIES, DIETARY_TAGS } from "./catalog";
import type { Database } from "./db";
import { products, type NewProduct } from "./schema";

export const SeedProductSchema = z
  .object({
    id: z.string().regex(/^p\d{3}$/),
    name: z.string().trim().min(1),
    brand: z.string().trim().min(1),
    category: z.enum(CATEGORIES),
    description: z.string().trim().min(1),
    tags: z.array(z.string().trim().min(1)),
    dietary: z.array(z.enum(DIETARY_TAGS)),
    price_cents: z.number().int().positive(),
    currency: z.literal("USD"),
    stock_qty: z.number().int().nonnegative(),
  })
  .strict();

export const SeedCatalogSchema = z
  .array(SeedProductSchema)
  .min(1)
  .superRefine((items, ctx) => {
    const seen = { id: new Set<string>(), name: new Set<string>() };
    items.forEach((item, i) => {
      for (const key of ["id", "name"] as const) {
        if (seen[key].has(item[key])) {
          ctx.addIssue({ code: "custom", path: [i, key], message: `Duplicate ${key}: ${item[key]}` });
        }
        seen[key].add(item[key]);
      }
    });
  });

export type SeedProduct = z.infer<typeof SeedProductSchema>;

export function toProductRow(p: SeedProduct): NewProduct {
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    description: p.description,
    tags: p.tags,
    dietary: p.dietary,
    priceCents: p.price_cents,
    currency: p.currency,
    stockQty: p.stock_qty,
    searchText: [p.name, p.brand, p.category, p.description, ...p.tags, ...p.dietary].join(" "),
  };
}

const excluded = (column: string) => sql.raw(`excluded.${column}`);

export async function seedCatalog(db: Database, catalog: SeedProduct[]) {
  const rows = catalog.map(toProductRow);

  return db.transaction(async (tx) => {
    await tx
      .insert(products)
      .values(rows)
      .onConflictDoUpdate({
        target: products.id,
        set: {
          name: excluded("name"),
          brand: excluded("brand"),
          category: excluded("category"),
          description: excluded("description"),
          tags: excluded("tags"),
          dietary: excluded("dietary"),
          priceCents: excluded("price_cents"),
          currency: excluded("currency"),
          stockQty: excluded("stock_qty"),
          searchText: excluded("search_text"),
          updatedAt: sql`now()`,
        },
      });

    const removed = await tx
      .delete(products)
      .where(
        notInArray(
          products.id,
          rows.map((r) => r.id),
        ),
      )
      .returning({ id: products.id });

    return { upserted: rows.length, removed: removed.length };
  });
}
