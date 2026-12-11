import { z } from "zod";
import { QueryFiltersSchema } from "@/lib/query-filters";
import { apiRoute } from "@/lib/api-route";
import { searchProducts } from "@/lib/search-service";

const QuerySchema = z.string().trim().min(1, "Missing ?q=").max(200, "Query too long (max 200 characters)");

const parseJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const start = apiRoute("search", Number(process.env.SEARCH_RATE_LIMIT) || 30);

export async function GET(request: Request) {
  const { respond, limited } = start(request);
  if (limited) return limited;

  const params = new URL(request.url).searchParams;
  const q = QuerySchema.safeParse(params.get("q") ?? "");
  if (!q.success) return respond(400, { error: q.error.issues[0].message });

  const rawFilters = params.get("filters");
  const filters = rawFilters === null ? null : QueryFiltersSchema.safeParse(parseJson(rawFilters));
  if (filters && !filters.success) return respond(400, { error: "Invalid filters" });

  try {
    const result = await searchProducts(q.data, filters?.data);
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
