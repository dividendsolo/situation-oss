import type { Metadata } from "next";
import Link from "next/link";
import {
  ABOUT_BAR,
  ABOUT_DESCRIPTION,
  ABOUT_HEADING,
  ABOUT_TITLE,
  AUTHOR_PATH,
  authorNode,
  FOUNDER_SENTENCE,
} from "@/about/author";
import { AuthorByline } from "@/about/byline";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { loadContactEmail } from "@/config/situations";
import { SITE_ID, SITUATION_DESCRIPTION } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";

export const metadata: Metadata = publicPageMetadata({
  path: AUTHOR_PATH,
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
});

const body = "text-base leading-relaxed text-body";

export default function AboutPage() {
  const origin = siteOrigin();
  const url = `${origin}${AUTHOR_PATH}`;
  const email = loadContactEmail();
  return (
    <SitePage
      bar={ABOUT_BAR}
      nav={
        <Link
          href="/desk"
          className="inline-flex min-h-11 items-center hover:text-amber"
        >
          Back to the desk
        </Link>
      }
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: ABOUT_HEADING,
          description: ABOUT_DESCRIPTION,
          url,
          isPartOf: { "@id": SITE_ID },
          mainEntity: authorNode(origin),
        }}
      />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {ABOUT_HEADING}
        </h1>
        <div className="mt-4">
          <AuthorByline />
        </div>
        <p className={`mt-6 text-lg ${body}`}>{FOUNDER_SENTENCE}</p>
        <p className={`mt-5 ${body}`}>{SITUATION_DESCRIPTION}</p>
        <p className={`mt-5 ${body}`}>
          Every ship is one line in{" "}
          <Link href="/changelog" className="text-amber">
            the changelog
          </Link>
          , newest first. Questions go to{" "}
          <a href={`mailto:${email}`} className="text-amber">
            {email}
          </a>
          .
        </p>
        <p className={`mt-5 ${body}`}>
          The desk is at{" "}
          <Link href="/desk" className="text-amber">
            /desk
          </Link>
          , and the data behind it is free to reuse at{" "}
          <Link href="/data" className="text-amber">
            /data
          </Link>
          .
        </p>
      </main>
    </SitePage>
  );
}
