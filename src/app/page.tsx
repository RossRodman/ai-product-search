"use client";

import { useState } from "react";
import type { SearchResponse } from "@/lib/search-response";

const EXAMPLES = [
  "vegan protein under $40",
  "веганський протеїн до 40$",
  "chocolat protien bar",
  "cheapest keto snack",
];

export default function Home() {
  const [query, setQuery] = useState("");
  const [data, setData] = useState<SearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search(q: string) {
    if (!q.trim()) return;
    setQuery(q);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Search failed");
      setData(json);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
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
          placeholder="vegan protein under $40"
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

      {error && <p className="mt-6 text-red-600">{error}</p>}

      {data && (
        <section className="mt-8">
          <pre className="overflow-x-auto rounded-md bg-neutral-100 p-3 text-xs dark:bg-neutral-900">
            {JSON.stringify({ parser: data.parser, mode: data.mode, filters: data.filters }, null, 2)}
          </pre>
          <p className="mt-4 text-sm text-neutral-500">{data.results.length} results</p>
          <ul className="mt-2 divide-y divide-neutral-200 dark:divide-neutral-800">
            {data.results.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-sm text-neutral-500">
                    {p.brand} · {p.category} {p.dietary.length > 0 && `· ${p.dietary.join(", ")}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-medium">{p.price.formatted}</p>
                  <p className={`text-xs ${p.inStock ? "text-green-600" : "text-neutral-400"}`}>
                    {p.inStock ? `In stock (${p.stockQty})` : "Out of stock"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
