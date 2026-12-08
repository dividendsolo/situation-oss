import { getDb } from "@/db/server";
import { loadDataset } from "@/public-data/read";
import { csvFor, csvName } from "@/public-data/series";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const dataset = await loadDataset(getDb(), slug, new Date());
  if (!dataset) return new Response("No such chart\n", { status: 404 });
  return new Response(csvFor(dataset), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvName(slug)}"`,
    },
  });
}
