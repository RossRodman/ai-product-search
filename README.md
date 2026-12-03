# AI product search

Natural-language search for a store: a query like **"vegan protein under $40"** is turned into structured filters (Claude) and combined with semantic search (OpenAI embeddings + pgvector) over 200 test products. Prices and stock come **only from the database**: the LLM returns search intent and never sees or outputs product data.

Handles typos (pg_trgm), synonyms and other languages (embeddings, plus the LLM normalising the query to English).

## Stack

Next.js (App Router, TypeScript) · Postgres + pgvector · Claude (`@anthropic-ai/sdk`, structured outputs) · OpenAI `text-embedding-3-small` · Vitest · Vercel

## How a search works

```
query ──► Claude ──► QueryFilters {semantic_query, category, dietary, min/max price, in_stock_only, sort}
   └────► OpenAI embedding ─┐
                            ▼
          SQL: hard filters in WHERE + score = 0.75·vector + 0.25·trigram
                            ▼
          rows from DB ──► response (price/stock copied verbatim)
```

If Claude is unavailable, a heuristic parser is used. If there is no OpenAI key, ranking is keyword-only.

## Getting started

```bash
corepack enable               # once: provides the pnpm version pinned in package.json
cp .env.example .env          # fill in keys (optional for a first run)
pnpm install
pnpm db:up                    # Postgres + pgvector in Docker (port 5433)
pnpm db:setup                 # schema + 200 products (+ embeddings if OPENAI_API_KEY is set)
pnpm dev                      # http://localhost:3000
```

Claude credentials: `ant auth login` locally, or set `ANTHROPIC_API_KEY` (required on Vercel).

## Scripts

| Script                      | What it does                                              |
| --------------------------- | --------------------------------------------------------- |
| `pnpm data:generate`        | Regenerates `data/products.json` (deterministic)          |
| `pnpm db:setup`             | Creates the schema, upserts the products, adds embeddings |
| `pnpm test`                 | Tests, including "AI never invents a price"               |
| `pnpm typecheck`            | `tsc --noEmit`                                            |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                                         |
| `pnpm test:e2e`             | Playwright E2E (builds the app first)                     |

CI (GitHub Actions) runs lint, format check, typecheck, unit tests, and a production build with E2E on every PR and push to `main`.

## Layout

```
db/schema.sql                 products table, pgvector HNSW + trigram indexes
data/products.json            200 test products
scripts/                      generator and DB setup
src/lib/catalog.ts            shared categories / dietary tags
src/lib/query-parser.ts       Claude → QueryFilters (+ heuristic fallback)
src/lib/search.ts             SQL builder, row → result mapping
src/lib/search-service.ts     parse + embed + query
src/app/api/search/route.ts   GET /api/search?q=
src/app/page.tsx              demo UI
tests/                        Vitest
```

## Deploying to Vercel

1. Create a Postgres with pgvector (Neon or Supabase), then run `DATABASE_URL=... pnpm db:setup` against it.
2. Import the repo in Vercel, and set `DATABASE_URL`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`.
