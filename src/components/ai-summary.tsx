"use client";

import { useEffect, useState } from "react";
import type { ExplainResponse, Explanation } from "@/lib/explanation";
import type { ProductResult } from "@/lib/search-response";

export const EXPLAINED_RESULTS = 5;

export function AiSummary({ query, results }: { query: string; results: ProductResult[] }) {
  const [explanation, setExplanation] = useState<Explanation | null | undefined>(undefined);
  const ids = results.slice(0, EXPLAINED_RESULTS).map((p) => p.id);
  const idsKey = ids.join(",");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, ids: idsKey.split(",") }),
      signal: controller.signal,
    })
      .then(async (res) =>
        setExplanation(res.ok ? ((await res.json()) as ExplainResponse).explanation : null),
      )
      .catch(() => controller.signal.aborted || setExplanation(null));
    return () => controller.abort();
  }, [query, idsKey]);

  if (explanation === undefined) {
    return <p className="mt-4 text-sm text-neutral-400">Writing an AI summary…</p>;
  }
  if (explanation === null) return null;

  const byId = new Map(results.map((p) => [p.id, p]));

  return (
    <aside
      aria-label="AI summary"
      className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm dark:border-neutral-800 dark:bg-neutral-900"
    >
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">AI summary</p>
      <p className="mt-1">{explanation.summary}</p>
      {explanation.picks.length > 0 && (
        <ul className="mt-2 space-y-1">
          {explanation.picks.map(({ id, reason }) => {
            const product = byId.get(id);
            if (!product) return null;
            return (
              <li key={id} data-testid="ai-pick">
                <span className="font-medium">{product.name}</span> ·{" "}
                <span data-testid="pick-price">{product.price.formatted}</span> — {reason}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-xs text-neutral-400">
        Written by AI from product details without prices. Prices come from the store database.
      </p>
    </aside>
  );
}
