import { siteOrigin } from "@/app/site-head";
import { getDb } from "@/db/server";
import { chartSvg } from "@/public-data/chart";
import { loadDataset } from "@/public-data/read";

export const dynamic = "force-dynamic";

const CACHE_SECONDS = 300;

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const dataset = await loadDataset(getDb(), slug, new Date());
  if (!dataset) return new Response("No such chart\n", { status: 404 });
  return new Response(chartSvg(dataset, siteOrigin()), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}`,
    },
  });
}
