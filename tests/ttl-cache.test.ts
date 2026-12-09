import { describe, expect, it } from "vitest";
import { createTtlCache } from "@/lib/ttl-cache";

describe("TTL cache", () => {
  it("returns values until they expire", () => {
    let t = 0;
    const cache = createTtlCache<number>(10, 1000, () => t);

    cache.set("a", 1);
    t = 999;
    expect(cache.get("a")).toBe(1);
    t = 1000;
    expect(cache.get("a")).toBeUndefined();
  });

  it("drops the oldest entry when full", () => {
    const cache = createTtlCache<number>(2, 1000);

    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);

    expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([undefined, 2, 3]);
  });
});
