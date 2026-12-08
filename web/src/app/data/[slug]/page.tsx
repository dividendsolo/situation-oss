import { notFound, redirect } from "next/navigation";
import { datasetDefinition } from "@/public-data/datasets";
import { DATA_PATH } from "@/public-data/urls";

export const dynamic = "force-dynamic";

export default async function ChartAnchor({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!datasetDefinition(slug)) notFound();
  redirect(`${DATA_PATH}#${slug}`);
}
