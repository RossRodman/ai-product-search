export function createTtlCache<T>(max: number, ttlMs: number, now = Date.now) {
  const entries = new Map<string, { value: T; expiresAt: number }>();

  return {
    get(key: string): T | undefined {
      const entry = entries.get(key);
      return entry && entry.expiresAt > now() ? entry.value : undefined;
    },
    set(key: string, value: T) {
      if (entries.size >= max) entries.delete(entries.keys().next().value!);
      entries.set(key, { value, expiresAt: now() + ttlMs });
    },
  };
}

export const cacheKey = (query: string) => query.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
