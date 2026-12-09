import { z } from "zod";
import { createRateLimiter } from "@/lib/rate-limit";
import { searchProducts } from "@/lib/search-service";

const QuerySchema = z.string().trim().min(1, "Missing ?q=").max(200, "Query too long (max 200 characters)");

const RATE_LIMIT = 30;
const rateLimit = createRateLimiter(RATE_LIMIT, 60_000);

export async function GET(request: Request) {
  const started = performance.now();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const rate = rateLimit(ip);
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-RateLimit-Limit": String(RATE_LIMIT),
    "X-RateLimit-Remaining": String(rate.remaining),
  });

  const respond = (status: number, body: object, log: object = {}) => {
    console.info(
      JSON.stringify({ event: "search", status, ms: Math.round(performance.now() - started), ...log }),
    );
    return Response.json(body, { status, headers });
  };

  if (!rate.allowed) {
    headers.set("Retry-After", String(rate.retryAfterSeconds));
    return respond(429, { error: "Too many requests, try again later" });
  }

  const q = QuerySchema.safeParse(new URL(request.url).searchParams.get("q") ?? "");
  if (!q.success) return respond(400, { error: q.error.issues[0].message });

  try {
    const result = await searchProducts(q.data);
    return respond(200, result, {
      query: q.data,
      parser: result.parser,
      cached: result.cached,
      mode: result.mode,
      results: result.results.length,
    });
  } catch (err) {
    console.error(err);
    return respond(500, { error: "Search failed" }, { query: q.data });
  }
}
