import { z } from "zod";
import { apiRoute } from "@/lib/api-route";
import { explainSearch } from "@/lib/explanation-service";

const ExplainRequestSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
    ids: z
      .array(z.string().regex(/^p\d{3}$/))
      .min(1)
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate ids"),
  })
  .strict();

const start = apiRoute("explain", Number(process.env.EXPLAIN_RATE_LIMIT) || 10);

export async function POST(request: Request) {
  const { respond, limited } = start(request);
  if (limited) return limited;

  const body = ExplainRequestSchema.safeParse(await request.json().catch(() => undefined));
  if (!body.success) return respond(400, { error: "Invalid request" });

  try {
    const result = await explainSearch(body.data.query, body.data.ids);
    return respond(200, result, {
      query: body.data.query,
      ids: body.data.ids.length,
      cached: result.cached,
      explained: result.explanation !== null,
    });
  } catch (err) {
    console.error(err);
    return respond(500, { error: "Explanation failed" }, { query: body.data.query });
  }
}
