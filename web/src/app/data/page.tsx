import type { Metadata } from "next";
import Link from "next/link";
import { AuthorByline } from "@/about/byline";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { getDb } from "@/db/server";
import { SITE_ID } from "@/landing/seo";
import { loadDatasets } from "@/public-data/read";
import {
  DATA_BAR,
  DATA_DESCRIPTION,
  DATA_HEADING,
  DATA_LEAD,
  DATA_TITLE,
} from "@/public-data/seo";
import { DATA_PATH } from "@/public-data/urls";
import { publicPageMetadata } from "@/seo/page-metadata";
import { DatasetBlock } from "./dataset-block";
import "./data.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: DATA_PATH,
  title: DATA_TITLE,
  description: DATA_DESCRIPTION,
});

export default async function DataPage() {
  const origin = siteOrigin();
  const datasets = await loadDatasets(getDb(), new Date());
  return (
    <SitePage
      bar={DATA_BAR}
      nav={
        <Link href="/desk" className="data-ghost">
          Back to the desk
        </Link>
      }
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Dataset",
          name: DATA_HEADING,
          description: DATA_DESCRIPTION,
          url: `${origin}${DATA_PATH}`,
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <main className="data-page">
        <header className="data-intro">
          <h1>{DATA_HEADING}</h1>
          <p>{DATA_LEAD}</p>
        </header>
        <AuthorByline className="mb-8" />
        {datasets.map((dataset) => (
          <DatasetBlock key={dataset.slug} dataset={dataset} origin={origin} />
        ))}
      </main>
    </SitePage>
  );
}
