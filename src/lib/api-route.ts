import { createRateLimiter } from "./rate-limit";

export function apiRoute(event: string, limit: number) {
  const rateLimit = createRateLimiter(limit, 60_000);

  return (request: Request) => {
    const started = performance.now();
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
    const rate = rateLimit(ip);
    const headers = new Headers({
      "Cache-Control": "no-store",
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(rate.remaining),
    });

    const respond = (status: number, body: object, log: object = {}) => {
      console.info(JSON.stringify({ event, status, ms: Math.round(performance.now() - started), ...log }));
      return Response.json(body, { status, headers });
    };

    if (rate.allowed) return { respond, limited: null };
    headers.set("Retry-After", String(rate.retryAfterSeconds));
    return { respond, limited: respond(429, { error: "Too many requests, try again later" }) };
  };
}
