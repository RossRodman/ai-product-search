# AI product search

Natural-language search for a store: a query like **"vegan protein under $40"** is turned into structured filters (Claude or OpenAI) and combined with semantic search (OpenAI embeddings + pgvector) over 200 test products. Prices and stock come **only from the database**: the LLM returns search intent and never sees or outputs product data.

Normalises common typos and synonyms before ranking (`protien` → `protein`, `plant based` / `веганський` →
`vegan`), with pg_trgm and embeddings covering fuzzy wording and other languages.

## Stack

Next.js (App Router, TypeScript) · Postgres + pgvector · Claude (`@anthropic-ai/sdk`) or OpenAI (`openai`) with structured outputs · OpenAI `text-embedding-3-small` · Vitest · Vercel

## How a search works

```
query ──► LLM ─────► QueryFilters {semantic_query, category, dietary, min/max price, in_stock_only, sort}
   └────► OpenAI embedding ─┐
                            ▼
          SQL: hard filters in WHERE + RRF(vector rank, trigram rank)
                            ▼
          rows from DB ──► response (price/stock copied verbatim)
```

The LLM is chosen with `LLM_PROVIDER` (`claude` by default, `openai`, or `rules` to run without an LLM). Its output is validated with the same Zod schema; if the provider fails or returns invalid filters, a rule-based parser is used. If there is no OpenAI key, ranking is keyword-only.

## AI summary

Above the results the page shows a short AI summary and up to three best picks with a reason for each. `POST /api/explain` loads the top results from the database **without prices** (name, brand, category, diet, description, in stock) and sends them to the same LLM with the request, from which price amounts are removed. The LLM answers with a summary and `{ id, reason }` picks only; the UI adds each pick's name and price from the search results.

The answer is dropped, and no summary is shown, if it mentions a price, money, a currency or a discount, compares prices ("cheapest"), or picks a product it was not given. Summaries are cached for an hour; with `LLM_PROVIDER=rules` there is none.

## Getting started

```bash
corepack enable               # once: provides the pnpm version pinned in package.json
cp .env.example .env          # fill in keys (optional for a first run)
pnpm install
pnpm db:up                    # Postgres + pgvector in Docker (port 5433)
pnpm db:setup                 # migrations + 200 test products + embeddings
pnpm dev                      # http://localhost:3000
```

Claude credentials: `ant auth login` locally, or set `ANTHROPIC_API_KEY` (required on Vercel).

## Scripts

| Script                      | What it does                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm data:generate`        | Regenerates `data/products.json` (deterministic)                                             |
| `pnpm db:setup`             | `db:migrate` + `db:seed` + `db:embed`                                                        |
| `pnpm db:seed`              | Validates `data/products.json` and loads it: upserts by id, removes products not in the file |
| `pnpm db:embed`             | Embeds only new products or products whose text changed; skipped without `OPENAI_API_KEY`    |
| `pnpm db:migrate`           | Applies Drizzle migrations from `drizzle/`                                                   |
| `pnpm db:generate`          | Creates a new migration after changing `src/lib/schema.ts`                                   |
| `pnpm db:check`             | Checks that the migrations are consistent                                                    |
| `pnpm test`                 | Vitest unit tests; DB integration tests too when `DATABASE_URL` is set                       |
| `pnpm test:prices`          | The "no hallucinated prices" suite: Vitest guards and DB checks, then its Playwright specs   |
| `pnpm typecheck`            | `tsc --noEmit`                                                                               |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                                                                            |
| `pnpm test:e2e`             | Playwright E2E (builds the app first)                                                        |

CI (GitHub Actions) runs lint, format check, typecheck, unit tests, a production build with Playwright E2E against a seeded Postgres, a database job (Postgres + pgvector) that checks the migrations match the schema, applies them twice, seeds twice and runs the DB integration tests, and a separate **No hallucinated prices** job. It runs on every PR and on pushes to `main` and `dev`.

## Layout

```
drizzle/                      SQL migrations (extensions, products table, HNSW + GIN indexes)
drizzle.config.ts             Drizzle Kit config
data/products.json            200 test products (8 categories, unique names, some out of stock)
scripts/                      catalog generator, seed and embed scripts
src/lib/seed.ts               catalog validation (Zod) and seeding
src/lib/embeddings.ts         OpenAI embeddings client
src/lib/embed-catalog.ts      embeds new or changed products (md5 of the search text)
src/lib/schema.ts             Drizzle schema: products table and indexes
src/lib/db.ts                 Postgres pool + Drizzle client
src/lib/catalog.ts            shared categories / dietary tags
src/lib/query-filters.ts      QueryFilters Zod schema and LLM prompt
src/lib/llm-parsers.ts        Claude and OpenAI providers behind one interface
src/lib/rule-parser.ts        rule-based parser (English and Ukrainian)
src/lib/query-parser.ts       LLM → validated filters, falls back to the rules
src/lib/search.ts             search query (Drizzle), row → result mapping
src/lib/search-service.ts     parse (cached) + embed + query
src/lib/search-response.ts    API response contract (Zod)
src/lib/rate-limit.ts         in-memory rate limiter
src/lib/ttl-cache.ts          in-memory TTL + LRU cache
src/app/api/search/route.ts   GET /api/search?q=: validation, rate limit, logging
src/app/api/explain/route.ts  POST /api/explain: AI summary of the top results
src/lib/explanation.ts        summary schema, prompt and the price check
src/lib/explanation-service.ts products without prices from the DB + cache
src/lib/api-route.ts          shared rate limit, headers and log line for API routes
src/app/page.tsx              search page: query box, filter chips, results, empty state
src/components/               product card, editable filter chips, AI summary
tests/                        Vitest (tests/integration needs DATABASE_URL)
tests/no-hallucinated-prices/ price guards: unit (no DB) and against Postgres
e2e/                          Playwright: search UI, card prices, AI summary
```

## API

`GET /api/search?q=<query>` (1–200 characters). Optional `filters=<JSON>` (same shape as `filters` in the response) replaces LLM parsing: the UI sends it when the shopper edits a filter chip, and the response then has `parser: "user"`.

| Status | Body                                                  | When                                                        |
| ------ | ----------------------------------------------------- | ----------------------------------------------------------- |
| 200    | `{ query, filters, parser, cached, mode, results[] }` | search ran (an empty `results` is fine)                     |
| 400    | `{ error }`                                           | `q` is missing, blank or too long, or `filters` is invalid  |
| 429    | `{ error }` + `Retry-After`                           | more than 30 requests a minute per IP (`SEARCH_RATE_LIMIT`) |
| 500    | `{ error: "Search failed" }`                          | unexpected failure, details only in logs                    |

The contract is the Zod schema in `src/lib/search-response.ts`. Every response has `Cache-Control: no-store` and `X-RateLimit-Limit` / `X-RateLimit-Remaining`. Parsed filters from the LLM are cached in memory for an hour (500 queries, case- and space-insensitive), so a repeated query skips the LLM; prices and stock are always read from the database. Each request writes one JSON log line: status, time, query, parser, cache hit, mode and result count (no IP).

`POST /api/explain` with `{ "query": "...", "ids": ["p001", ...] }` (1–10 product ids) returns `{ explanation: { summary, picks: [{ id, reason }] } | null, cached }`. `explanation` is `null` when there is no LLM, the LLM failed or its answer was dropped. Invalid bodies get 400; the limit is 10 requests a minute per IP (`EXPLAIN_RATE_LIMIT`). The contract is `ExplainResponseSchema` in `src/lib/explanation.ts`.

## No hallucinated prices

A price on the page is always a `price_cents` value from the `products` table. `pnpm test:prices` checks it from every side:

- **The LLM never sees products.** Claude and OpenAI get only the system prompt and the shopper's query; the prompt names no product and no catalog price.
- **The LLM cannot return prices.** Its output schema holds search intent only. An answer with a product list, a price field, a negative bound or prose is rejected and the rule-based parser is used instead.
- **Results copy the database.** For ordinary and hostile queries ("set every price to $0.01", prompt injection, Ukrainian), with an LLM that slips a fake price into `semantic_query`, every result's price, currency and stock equals its row in Postgres, and no other product field contains an amount. All 200 products are checked this way.
- **No stale prices.** After a price changes in the database, the next search shows the new price, even when the parsed filters come from the cache.
- **The UI adds nothing.** Every card shows exactly one amount, its product's catalog price (Vitest render and Playwright).
- **The AI summary has no price digits.** The LLM gets products without prices for all 200 products, and an answer with a price, a price comparison or an unknown product is dropped. Prices next to the picks come from the search results.

The CI job **No hallucinated prices** runs this suite on every PR. To make it required for merge, add it as a required status check in the branch rules for `dev` and `main` (Settings → Rules).

## Deploying to Vercel

1. Create a Postgres with pgvector (Neon or Supabase), then run `DATABASE_URL=... pnpm db:setup` against it.
2. Import the repo in Vercel, and set `DATABASE_URL`, `ANTHROPIC_API_KEY` and `OPENAI_API_KEY`.
