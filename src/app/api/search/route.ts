import { searchProducts } from "@/lib/search-service";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return Response.json({ error: "Missing ?q=" }, { status: 400 });
  if (q.length > 200) return Response.json({ error: "Query too long" }, { status: 400 });

  try {
    return Response.json(await searchProducts(q));
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Search failed" }, { status: 500 });
  }
}
