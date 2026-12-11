export function createRateLimiter(limit: number, windowMs: number, now = Date.now) {
  const windows = new Map<string, { count: number; resetAt: number }>();

  return (key: string) => {
    const t = now();
    let window = windows.get(key);

    if (!window || window.resetAt <= t) {
      if (windows.size >= 10_000) windows.clear();
      window = { count: 0, resetAt: t + windowMs };
      windows.set(key, window);
    }

    window.count++;
    return {
      allowed: window.count <= limit,
      remaining: Math.max(0, limit - window.count),
      retryAfterSeconds: Math.ceil((window.resetAt - t) / 1000),
    };
  };
}
