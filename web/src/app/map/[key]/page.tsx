import { notFound, permanentRedirect } from "next/navigation";
import { loadMapSituations } from "@/config/situations";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MapPage({ params, searchParams }: Props) {
  const { key } = await params;
  if (!loadMapSituations().some((situation) => situation.key === key)) {
    notFound();
  }
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first) query.set(name, first);
  }
  const search = query.toString();
  permanentRedirect(search ? `/map?${search}` : "/map");
}
