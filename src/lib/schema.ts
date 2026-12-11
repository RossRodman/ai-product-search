import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, vector } from "drizzle-orm/pg-core";

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    brand: text("brand").notNull(),
    category: text("category").notNull(),
    description: text("description").notNull(),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    dietary: text("dietary")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("USD"),
    stockQty: integer("stock_qty").notNull().default(0),
    searchText: text("search_text").notNull(),
    embedding: vector("embedding", { dimensions: 1536 }),
    embeddingHash: text("embedding_hash"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("products_price_cents_check", sql`${t.priceCents} >= 0`),
    check("products_stock_qty_check", sql`${t.stockQty} >= 0`),
    index("products_category_idx").on(t.category),
    index("products_price_idx").on(t.priceCents),
    index("products_dietary_idx").using("gin", t.dietary),
    index("products_trgm_idx").using("gin", t.searchText.op("gin_trgm_ops")),
    index("products_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

export type NewProduct = typeof products.$inferInsert;
