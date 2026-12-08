import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EmbedViewGoal } from "@/analytics/embed-view-goal";
import { trackedSite } from "@/analytics/tracker";
import { loadMapSituation } from "@/config/situations";
import { ownFrame } from "@/map/framing";
import { loadMapPage, type Search } from "../../load";
import { MapView } from "../../map-view";
import "../../map-frame.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/app/desk/desk.css";
import "../../map-base.css";
import "../../map.css";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ key: string }>;
  searchParams: Promise<Search>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const situation = loadMapSituation((await params).key);
  return {
    title: situation ? `${situation.short} · Map · Situation` : "Situation",
    robots: { index: false, follow: true },
  };
}

export default async function MapEmbed({ params, searchParams }: Props) {
  const key = (await params).key;
  const request = await headers();
  const props = await loadMapPage(
    key,
    await searchParams,
    true,
    ownFrame(request),
  );
  if (!props) notFound();
  return (
    <>
      <EmbedViewGoal embed={key} site={trackedSite()} />
      <MapView {...props} />
    </>
  );
}
