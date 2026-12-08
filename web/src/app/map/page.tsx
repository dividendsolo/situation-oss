import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/app/site-head";
import { SITE_ID, SITUATION_URL } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import { MAP_DESCRIPTION, MAP_NAME, MAP_TITLE } from "./copy";
import { loadMapPage, type Search } from "./load";
import { MapView } from "./map-view";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/app/desk/desk.css";
import "./map-frame.css";
import "./map-base.css";
import "./map.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: "/map",
  title: MAP_TITLE,
  description: MAP_DESCRIPTION,
});

const MAP_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  name: MAP_NAME,
  description: MAP_DESCRIPTION,
  url: `${SITUATION_URL}/map`,
  isPartOf: { "@id": SITE_ID },
};

export default async function OneMap({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const props = await loadMapPage(null, await searchParams, false);
  if (!props) notFound();
  return (
    <>
      <JsonLd data={MAP_JSON_LD} />
      <MapView {...props} />
    </>
  );
}
