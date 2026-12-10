"use client";

import { useState } from "react";
import { CATEGORIES, DIETARY_TAGS, SORT_OPTIONS } from "@/lib/catalog";
import type { QueryFilters } from "@/lib/query-filters";

const SORT_LABELS: Record<(typeof SORT_OPTIONS)[number], string> = {
  relevance: "Best match",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
};

const chip =
  "flex items-center gap-1 rounded-full border border-neutral-300 px-3 py-1 text-sm dark:border-neutral-700";
const select = "bg-transparent text-sm outline-none";

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onClick}
      className="text-neutral-400 hover:text-current"
    >
      ×
    </button>
  );
}

function PriceChip({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() && Number.isFinite(n) && n >= 0 && n !== value) onChange(n);
    else setDraft(String(value));
  };

  return (
    <li className={chip}>
      {label} $
      <input
        aria-label={`${label} price`}
        type="number"
        min={0}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        className="w-14 bg-transparent outline-none"
      />
      <RemoveButton label={`${label.toLowerCase()} price`} onClick={() => onChange(null)} />
    </li>
  );
}

export function FilterChips({
  filters,
  onChange,
}: {
  filters: QueryFilters;
  onChange: (filters: QueryFilters) => void;
}) {
  const set = (patch: Partial<QueryFilters>) => onChange({ ...filters, ...patch });
  const otherDiets = DIETARY_TAGS.filter((t) => !filters.dietary.includes(t));

  return (
    <ul aria-label="Applied filters" className="flex flex-wrap items-center gap-2">
      <li className={chip}>
        <select
          aria-label="Category"
          value={filters.category ?? ""}
          onChange={(e) => set({ category: (e.target.value || null) as QueryFilters["category"] })}
          className={select}
        >
          <option value="">Any category</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </li>

      {filters.dietary.map((tag) => (
        <li key={tag} className={chip}>
          {tag}
          <RemoveButton
            label={tag}
            onClick={() => set({ dietary: filters.dietary.filter((t) => t !== tag) })}
          />
        </li>
      ))}

      {otherDiets.length > 0 && (
        <li className={`${chip} border-dashed`}>
          <select
            aria-label="Add dietary filter"
            value=""
            onChange={(e) =>
              set({ dietary: [...filters.dietary, e.target.value as (typeof DIETARY_TAGS)[number]] })
            }
            className={select}
          >
            <option value="">+ diet</option>
            {otherDiets.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </li>
      )}

      {filters.min_price_usd != null && (
        <PriceChip
          key={`min-${filters.min_price_usd}`}
          label="Min"
          value={filters.min_price_usd}
          onChange={(v) => set({ min_price_usd: v })}
        />
      )}
      {filters.max_price_usd != null && (
        <PriceChip
          key={`max-${filters.max_price_usd}`}
          label="Max"
          value={filters.max_price_usd}
          onChange={(v) => set({ max_price_usd: v })}
        />
      )}

      <li>
        <button
          type="button"
          aria-pressed={filters.in_stock_only}
          onClick={() => set({ in_stock_only: !filters.in_stock_only })}
          className={`${chip} ${filters.in_stock_only ? "bg-neutral-900 text-white dark:bg-white dark:text-black" : ""}`}
        >
          In stock only
        </button>
      </li>

      <li className={chip}>
        <select
          aria-label="Sort"
          value={filters.sort}
          onChange={(e) => set({ sort: e.target.value as QueryFilters["sort"] })}
          className={select}
        >
          {SORT_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {SORT_LABELS[s]}
            </option>
          ))}
        </select>
      </li>
    </ul>
  );
}
