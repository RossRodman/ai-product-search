CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS products (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  brand        TEXT NOT NULL,
  category     TEXT NOT NULL,
  description  TEXT NOT NULL,
  tags         TEXT[] NOT NULL DEFAULT '{}',
  dietary      TEXT[] NOT NULL DEFAULT '{}',
  -- Money as integer cents: the only source of truth for prices.
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  currency     TEXT NOT NULL DEFAULT 'USD',
  stock_qty    INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  -- Text used both for the embedding and for fuzzy (typo-tolerant) matching.
  search_text  TEXT NOT NULL,
  embedding    vector(1536),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS products_category_idx ON products (category);
CREATE INDEX IF NOT EXISTS products_price_idx    ON products (price_cents);
CREATE INDEX IF NOT EXISTS products_dietary_idx  ON products USING gin (dietary);
CREATE INDEX IF NOT EXISTS products_trgm_idx     ON products USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS products_embedding_idx
  ON products USING hnsw (embedding vector_cosine_ops);
