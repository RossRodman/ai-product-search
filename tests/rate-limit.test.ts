import { describe, expect, it } from "vitest";
import { createRateLimiter } from "@/lib/rate-limit";

describe("rate limiter", () => {
  it("allows up to the limit per key within a window, then resets", () => {
    let t = 0;
    const check = createRateLimiter(2, 60_000, () => t);

    expect(check("a")).toMatchObject({ allowed: true, remaining: 1 });
    expect(check("a")).toMatchObject({ allowed: true, remaining: 0 });
    expect(check("a")).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 60 });
    expect(check("b")).toMatchObject({ allowed: true, remaining: 1 });

    t = 59_500;
    expect(check("a")).toMatchObject({ allowed: false, retryAfterSeconds: 1 });

    t = 60_000;
    expect(check("a")).toMatchObject({ allowed: true, remaining: 1 });
  });
});
