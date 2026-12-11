"use client";

import { useState } from "react";
import { AiSummary } from "@/components/ai-summary";
import { FilterChips } from "@/components/filter-chips";
import { ProductCard } from "@/components/product-card";
import type { QueryFilters } from "@/lib/query-filters";
import type { SearchResponse } from "@/lib/search-response";

const EXAMPLES = [
  "vegan protein under $40",
  "веганський протеїн до 40$",
  "chocolat protien bar",
  "cheapest keto snack",
];

const PARSER_LABELS: Record<SearchResponse["parser"], string> = {
  claude: "Claude",
  openai: "OpenAI",
  rules: "rules",
  user: "you",
};

const hasNarrowingFilters = (f: QueryFilters) =>
  f.category !== null || f.dietary.length > 0 || f.min_price_usd !== null || f.max_price_usd !== null;

export default function Home() {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search(q: string, filters?: QueryFilters) {
    if (!q.trim()) return;
    setQuery(q);
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q });
      if (filters) params.set("filters", JSON.stringify(filters));
      const res = await fetch(`/api/search?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Search failed");
      setData(json);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const refine = (filters: QueryFilters) => data && search(data.query, filters);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-12">
      <h1 className="text-2xl font-semibold">AI product search</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Ask in your own words. Prices and stock come only from the store database.
      </p>

      <form
        className="mt-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          search(query);
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={200}
          placeholder="vegan protein under $40"
          aria-label="Search products"
          className="flex-1 rounded-md border border-neutral-300 px-3 py-2 dark:border-neutral-700 dark:bg-neutral-900"
        />
        <button
          disabled={loading}
          className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          {loading ? "Searching…" : "Search"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => search(ex)}
            className="rounded-full border px-3 py-1 text-xs text-neutral-600 dark:text-neutral-300"
          >
            {ex}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-6 text-red-600">
          {error}
        </p>
      )}

      {data && (
        <section aria-busy={loading} className={`mt-8 ${loading ? "opacity-60" : ""}`}>
          <FilterChips filters={data.filters} onChange={refine} />

          <p className="mt-4 text-sm text-neutral-500">
            {data.results.length} {data.results.length === 1 ? "result" : "results"} · filters by{" "}
            {PARSER_LABELS[data.parser]}
            {data.cached ? " (cached)" : ""} · {data.mode} search
          </p>

          {data.results.length > 0 && (
            <AiSummary
              key={`${data.query}|${data.results.map((p) => p.id).join(",")}`}
              query={data.filters.semantic_query || data.query}
              results={data.results}
            />
          )}

          {data.results.length > 0 ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.results.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-dashed border-neutral-300 p-8 text-center dark:border-neutral-700">
              <h2 className="font-medium">No products match “{data.query}”</h2>
              <p className="mt-1 text-sm text-neutral-500">
                {hasNarrowingFilters(data.filters)
                  ? "Try removing a filter or raising the price limit."
                  : "Try different words or one of the examples above."}
              </p>
              {hasNarrowingFilters(data.filters) && (
                <button
                  type="button"
                  onClick={() =>
                    refine({
                      ...data.filters,
                      category: null,
                      dietary: [],
                      min_price_usd: null,
                      max_price_usd: null,
                    })
                  }
                  className="mt-4 rounded-md border px-3 py-1.5 text-sm"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
