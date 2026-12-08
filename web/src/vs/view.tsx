import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { SITE_ID } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import type { VsPage } from "./pages";

export const vsMetadata = (page: VsPage): Metadata =>
  publicPageMetadata({
    path: page.path,
    title: page.title,
    description: page.description,
  });

const body = "text-base leading-relaxed text-body";
const h2 = "mt-12 font-display text-2xl font-semibold text-text";
const row = "flex flex-wrap gap-x-4 border-b border-rule py-2";
const costRow =
  "grid grid-cols-1 gap-x-4 gap-y-1 border-b border-rule py-2 sm:grid-cols-[6rem_1fr_1fr]";
const time = "font-mono text-base text-muted";
const navLink = "inline-flex min-h-11 items-center hover:text-amber";
const plan = "font-mono text-base uppercase tracking-[0.12em]";

export function VsPageView({ page }: { page: VsPage }) {
  const origin = siteOrigin();
  const url = `${origin}${page.path}`;
  return (
    <SitePage
      bar={page.bar}
      nav={
        <>
          <Link href="/map" className={navLink}>
            The map
          </Link>
          <Link href="/desk" className={navLink}>
            The desk
          </Link>
        </>
      }
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: page.heading,
          description: page.description,
          url,
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {page.heading}
        </h1>
        <p className={`mt-6 text-lg ${body}`}>{page.lead}</p>
        <p className="mt-6 flex flex-wrap gap-x-6 font-mono text-base uppercase tracking-[0.12em]">
          <Link href="/desk" className={`${navLink} text-amber`}>
            Open the desk, free
          </Link>
          <Link href="/map" className={`${navLink} text-amber`}>
            See it on the map
          </Link>
        </p>

        <section>
          <h2 className={h2}>What each one costs</h2>
          <ul className="mt-4">
            {page.costs.map((cost) => (
              <li key={cost.plan} className={costRow}>
                <span className={`${plan} text-muted`}>{cost.plan}</span>
                <span className="text-text">Situation: {cost.situation}</span>
                <span className="text-text">
                  {page.competitor}: {cost.competitor}
                </span>
              </li>
            ))}
          </ul>
          <p className={`mt-4 ${body}`}>{page.costsNote}</p>
        </section>

        <section>
          <h2 className={h2}>Where {page.competitor} is the better tool</h2>
          <ul className="mt-4">
            {page.theirs.map((line) => (
              <li key={line} className={`${row} ${body} text-text`}>
                {line}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className={h2}>Where Situation is the better tool</h2>
          <ul className="mt-4">
            {page.ours.map((line) => (
              <li key={line} className={`${row} ${body} text-text`}>
                {line}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className={h2}>{page.factsHeading}</h2>
          <ul className="mt-4">
            {page.facts.map((fact) => (
              <li key={fact.claim} className="border-b border-rule py-3">
                <p className={`${body} text-text`}>{fact.claim}</p>
                <p className={time}>
                  <a
                    href={fact.source}
                    className="hover:text-amber"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {fact.sourceName}
                  </a>
                  {`, checked ${fact.checked}`}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className={h2}>How we checked it</h2>
          <ul className="mt-4">
            {page.checkedNote.map((line) => (
              <li key={line} className={`${row} ${body} text-text`}>
                {line}
              </li>
            ))}
          </ul>
        </section>

        <p className={`mt-12 ${body}`}>{page.close}</p>
        <p className="mt-6 flex flex-wrap gap-x-6 font-mono text-base uppercase tracking-[0.12em]">
          <Link href="/#week" className={`${navLink} text-amber`}>
            Put it live for 7 days, no card
          </Link>
          <Link href="/buy?plan=monthly" className={`${navLink} text-amber`}>
            Go live for $5
          </Link>
        </p>
      </main>
    </SitePage>
  );
}
