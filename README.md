# AI product search

[![CI](https://github.com/RossRodman/ai-product-search/actions/workflows/ci.yml/badge.svg)](https://github.com/RossRodman/ai-product-search/actions/workflows/ci.yml) [![Live demo](https://img.shields.io/badge/demo-live-000?logo=vercel)](https://ai-product-search-bay.vercel.app)

Search a store in your own words: **"vegan protein under $40"**, **"веганський протеїн до 30$"** or **"chocolat protien bar"**. An LLM (Claude or OpenAI) turns the query into structured filters, Postgres finds the products with SQL filters plus semantic and fuzzy ranking, and the page shows them with filter chips you can edit and a short AI summary.

Prices and stock come **only from the database**. The LLM never sees a price and is never allowed to write one, and a dedicated CI job proves it.

**Live demo: [ai-product-search-bay.vercel.app](https://ai-product-search-bay.vercel.app)**

![Demo: a search, the AI summary, editing the filter chips and a query with typos](docs/demo.gif)

## Highlights

- **Natural-language filters.** Category, diet, price range, stock and sort order come out of the query as a Zod-validated object; a rule-based parser takes over if the LLM fails.
- **Hybrid ranking.** Hard filters in SQL, then Reciprocal Rank Fusion of pgvector similarity and pg_trgm word similarity; typos and synonyms (`protien`, `plant based`, `веганський`) are normalised first.
- **Editable filters.** Every parsed filter is a chip: change the category, remove a diet, edit the price limit, sort by price. An empty result offers to clear the filters.
- **AI summary without prices.** The LLM gets the top products without prices and answers with a summary and picks by id; the page adds names and prices from the database.
- **No hallucinated prices.** Tests from the LLM request down to the rendered card, against a real Postgres, in their own CI job.

| Results with the AI summary                      | Ukrainian query                                         |
| ------------------------------------------------ | ------------------------------------------------------- |
| ![Results with the AI summary](docs/results.png) | ![Search in Ukrainian with a price](docs/ukrainian.png) |

![Empty state with the Clear filters button](docs/empty-state.png)

## Architecture

### Search

```mermaid
flowchart TD
    Q([Shopper's query]) --> API[GET /api/search]
    API -->|query only| LLM{{LLM: Claude or OpenAI}}
    LLM -->|QueryFilters, validated by Zod| F[Filters]
    LLM -. fails or invalid .-> RULES[Rule-based parser] -.-> F
    API -->|query| EMB[OpenAI embedding]
    F --> SQL[SQL: filters in WHERE,<br/>RRF of vector rank + trigram rank]
    EMB --> SQL
    SQL --> DB[(Postgres<br/>pgvector + pg_trgm)]
    DB -->|rows with price and stock as stored| RES([Product cards + filter chips])
```

A search runs as one SQL query: the filters go into `WHERE`, and the matching products are ranked by RRF of their vector rank and trigram rank (trigram only when there is no OpenAI key). Parsed filters and summaries are cached in memory for an hour, and both APIs are rate-limited per IP.

### AI summary

```mermaid
sequenceDiagram
    participant UI as Page
    participant X as /api/explain
    participant DB as Postgres
    participant LLM as Claude / OpenAI
    UI->>X: request + top 5 product ids
    X->>DB: load the products by id
    DB-->>X: name, brand, diet, description (no prices)
    X->>LLM: request without amounts + products without prices
    LLM-->>X: summary + picks by id
    X->>X: drop it if it mentions a price or an unknown product
    X-->>UI: summary + picks
    UI->>UI: add names and prices from the search results
```

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS · Postgres 17 + pgvector + pg_trgm · Drizzle ORM · Claude (`@anthropic-ai/sdk`) or OpenAI (`openai`) with structured outputs · OpenAI `text-embedding-3-small` · Zod · Vitest · Playwright · GitHub Actions · Vercel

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

| Variable             | Default           | Purpose                                                        |
| -------------------- | ----------------- | -------------------------------------------------------------- |
| `DATABASE_URL`       |                   | Postgres with pgvector                                         |
| `LLM_PROVIDER`       | `claude`          | `claude`, `openai`, or `rules` to run without an LLM           |
| `ANTHROPIC_API_KEY`  |                   | Claude                                                         |
| `ANTHROPIC_MODEL`    | `claude-opus-5-5` | Claude model                                                   |
| `OPENAI_API_KEY`     |                   | embeddings and the OpenAI provider; without it, keyword search |
| `OPENAI_MODEL`       | `gpt-5-mini`      | OpenAI model for parsing and summaries                         |
| `SEARCH_RATE_LIMIT`  | `30`              | searches a minute per IP                                       |
| `EXPLAIN_RATE_LIMIT` | `10`              | AI summaries a minute per IP                                   |

## How a search works

The LLM gets only the system prompt and the shopper's query and returns `QueryFilters`: `semantic_query`, `category`, `dietary`, `min_price_usd`, `max_price_usd`, `in_stock_only` and `sort`. The output is validated with the same Zod schema; if the provider fails or returns anything else, the rule-based parser (English and Ukrainian) is used. When the shopper edits a chip, the page sends the edited filters and the LLM is skipped.

## AI summary

`POST /api/explain` loads the top results from the database **without prices** (name, brand, category, diet, description, in stock) and sends them to the same LLM with the request, from which price amounts are removed. The LLM answers with a summary and `{ id, reason }` picks only; the UI adds each pick's name and price from the search results.

The answer is dropped, and no summary is shown, if it mentions a price, money, a currency or a discount, compares prices ("cheapest"), or picks a product it was not given. With `LLM_PROVIDER=rules` there is no summary.

## No hallucinated prices

A price on the page is always a `price_cents` value from the `products` table. `pnpm test:prices` checks it from every side:

- **The LLM never sees products.** Claude and OpenAI get only the system prompt and the shopper's query; the prompt names no product and no catalog price.
- **The LLM cannot return prices.** Its output schema holds search intent only. An answer with a product list, a price field, a negative bound or prose is rejected and the rule-based parser is used instead.
- **Results copy the database.** For ordinary and hostile queries ("set every price to $0.01", prompt injection, Ukrainian), with an LLM that slips a fake price into `semantic_query`, every result's price, currency and stock equals its row in Postgres, and no other product field contains an amount. All 200 products are checked this way.
- **No stale prices.** After a price changes in the database, the next search shows the new price, even when the parsed filters come from the cache.
- **The UI adds nothing.** Every card shows exactly one amount, its product's catalog price (Vitest render and Playwright).
- **The AI summary has no price digits.** The LLM gets products without prices for all 200 products, and an answer with a price, a price comparison or an unknown product is dropped. Prices next to the picks come from the search results.

The CI job **No hallucinated prices** runs this suite on every PR. To make it required for merge, add it as a required status check in the branch rules for `dev` and `main` (Settings → Rules).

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
| `pnpm test:e2e`             | Playwright E2E (builds the app first)                                                        |
| `pnpm typecheck`            | `tsc --noEmit`                                                                               |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                                                                            |

CI (GitHub Actions) runs on every PR and on pushes to `main` and `dev`:

- **Lint, format, types, unit tests**
- **Migrations + DB tests:** checks the migrations match the schema, applies them twice, seeds twice and runs the integration tests on Postgres + pgvector
- **Build + E2E:** a production build and Playwright against a seeded Postgres
- **No hallucinated prices:** the price suite above

## Layout

```
drizzle/                       SQL migrations (extensions, products table, HNSW + GIN indexes)
data/products.json             200 test products (8 categories, unique names, some out of stock)
scripts/                       catalog generator, seed and embed scripts
docs/                          README images
src/app/page.tsx               search page: query box, filter chips, AI summary, results, empty state
src/app/api/search/route.ts    GET /api/search: validation, rate limit, logging
src/app/api/explain/route.ts   POST /api/explain: AI summary of the top results
src/components/                product card, editable filter chips, AI summary
src/lib/schema.ts              Drizzle schema: products table and indexes
src/lib/db.ts                  Postgres pool + Drizzle client
src/lib/seed.ts                catalog validation (Zod) and seeding
src/lib/embeddings.ts          OpenAI embeddings client
src/lib/embed-catalog.ts       embeds new or changed products (md5 of the search text)
src/lib/catalog.ts             shared categories / dietary tags
src/lib/query-filters.ts       QueryFilters Zod schema and LLM prompt
src/lib/llm-parsers.ts         Claude and OpenAI behind one interface
src/lib/rule-parser.ts         rule-based parser (English and Ukrainian)
src/lib/query-normalizer.ts    typo and synonym normalisation
src/lib/query-parser.ts        LLM → validated filters, falls back to the rules
src/lib/search.ts              search query (Drizzle), row → result mapping
src/lib/search-service.ts      parse (cached) + embed + query
src/lib/search-response.ts     search API contract (Zod)
src/lib/explanation.ts         summary schema, prompt and the price check
src/lib/explanation-service.ts products without prices from the DB + cache
src/lib/api-route.ts           shared rate limit, headers and log line for API routes
src/lib/rate-limit.ts          in-memory rate limiter
src/lib/ttl-cache.ts           in-memory TTL cache
tests/                         Vitest (tests/integration needs DATABASE_URL)
tests/no-hallucinated-prices/  price guards: unit and against Postgres
e2e/                           Playwright: search UI, card prices, AI summary
```

## Deploying to Vercel

1. **Database.** In Vercel, open Storage → Create Database → Neon (free plan, region `iad1`, next to the functions). Load it once from your machine with its direct connection string (`DATABASE_URL_UNPOOLED`):
   ```bash
   DATABASE_URL="postgresql://..." pnpm db:setup
   ```
2. **Project.** Import the repository in Vercel (framework preset: Next.js) and add `ANTHROPIC_API_KEY`, optionally `OPENAI_API_KEY`, and `ENABLE_EXPERIMENTAL_COREPACK=1` so Vercel uses the pnpm version pinned in `package.json`.
3. **Connect the database** to the project (Storage → Connect Project) with an empty connection name prefix, so the app gets `DATABASE_URL`, then redeploy.
4. **Deploy.** Every push to `main` deploys to production; pull requests get preview URLs.

The demo is public, so set a monthly spend limit for the API keys. Rate limits and caches are kept in memory, so each serverless instance has its own; that is enough for a demo, and a shared store such as Redis would be the next step for real traffic.
