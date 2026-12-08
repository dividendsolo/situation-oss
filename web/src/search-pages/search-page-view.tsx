import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { CLOCK_PATH } from "@/clock/seo";
import { getDb } from "@/db/server";
import { faqJsonLd } from "@/faq/faq";
import { FaqSection } from "@/faq/faq-section";
import { SITE_ID } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import { deskPath } from "@/share/share";
import { searchFaq } from "./faq";
import { SEARCH_PAGES, type SearchPage } from "./pages";
import { searchPageData } from "./read";
import { updatedOn } from "./today";

export const searchMetadata = (page: SearchPage): Metadata =>
  publicPageMetadata({
    path: page.path,
    title: page.title,
    description: page.description,
  });

const stamp = (at: Date) =>
  `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

const body = "text-base leading-relaxed text-body";
const h2 = "mt-12 font-display text-2xl font-semibold text-text";
const row = "flex flex-wrap gap-x-4 border-b border-rule py-2";
const time = "font-mono text-base text-muted";
const navLink = "inline-flex min-h-11 items-center hover:text-amber";

export async function SearchPageView({ page }: { page: SearchPage }) {
  const origin = siteOrigin();
  const url = `${origin}${page.path}`;
  const data = await searchPageData(getDb(), page, new Date());
  const faq = searchFaq(page, url);
  const others = SEARCH_PAGES.filter((other) => other !== page);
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
          dateModified: data.readerAt.toISOString(),
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <JsonLd data={faqJsonLd(faq)} />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {page.heading}
        </h1>
        <p className={`mt-6 text-lg ${body}`}>{page.lead}</p>
        <p className="mt-6 flex flex-wrap gap-x-6 font-mono text-base uppercase tracking-[0.12em]">
          <Link href="/desk" className={`${navLink} text-amber`}>
            Open the desk
          </Link>
          <Link href="/map" className={`${navLink} text-amber`}>
            See it on the map
          </Link>
        </p>
        <p className={`mt-4 ${body}`}>
          <time
            dateTime={data.readerAt.toISOString()}
            className="font-mono text-muted"
          >
            {updatedOn(data.readerAt)}
          </time>
          . {data.change}
        </p>
        {page.embed && (
          <iframe
            src={page.embed.path}
            title={page.embed.title}
            loading="lazy"
            className="mt-6 block aspect-video w-full border border-rule bg-ground"
          />
        )}

        {page.oilAndAir && (
          <section>
            <h2 className={h2}>Over the strait now</h2>
            <ul className="mt-4">
              <li className={row}>
                {data.aircraft ? (
                  <>
                    <span className="text-text">
                      {data.aircraft.count} aircraft
                    </span>
                    <span className={time}>
                      over the strait, average for {data.aircraft.hour} UTC
                    </span>
                  </>
                ) : (
                  <span className={time}>
                    No aircraft count in the last 7 days.
                  </span>
                )}
              </li>
              {data.oil.map((entry) => (
                <li key={entry.label} className={row}>
                  <span className="text-text">
                    {entry.label} {entry.price}
                  </span>
                  <span className={time}>
                    {entry.change}
                    {entry.day ? `, close of ${entry.day}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {page.places && (
          <section>
            <h2 className={h2}>Where it was reported hit, last 7 days</h2>
            {data.places.length ? (
              <ul className="mt-4">
                {data.places.map((place) => (
                  <li key={place.name} className={row}>
                    <span className="text-text">{place.name}</span>
                    <span className={time}>
                      {place.reports === 1
                        ? "1 report"
                        : `${place.reports} reports`}
                      , newest {stamp(place.at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`mt-4 ${body}`}>
                No place reported hit in the last 7 days.
              </p>
            )}
          </section>
        )}

        <section>
          <h2 className={h2}>The newest on the {page.wire}</h2>
          {data.lines.length ? (
            <ul className="mt-4">
              {data.lines.map((line) => (
                <li key={line.id} className={row}>
                  <span className={time}>
                    {stamp(line.at)} · {line.source}
                  </span>
                  <Link
                    href={deskPath(String(line.id))}
                    className="text-text hover:text-amber"
                  >
                    {line.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`mt-4 ${body}`}>No lines in the last 7 days.</p>
          )}
        </section>

        <section>
          <h2 className={h2}>The other live maps</h2>
          <ul className="mt-4">
            {others.map((other) => (
              <li key={other.path} className={row}>
                <Link href={other.path} className="text-amber">
                  {other.name}
                </Link>
              </li>
            ))}
          </ul>
          <p className={`mt-4 ${body}`}>
            The same desk counts the debt each hour:{" "}
            <Link href={CLOCK_PATH} className="text-amber">
              the US debt clock
            </Link>
            .
          </p>
        </section>

        <FaqSection faq={faq} />

        <p className={`mt-12 ${body}`}>
          The free week puts the last hour on{" "}
          <Link href="/desk" className="text-amber">
            the desk
          </Link>
          , live: the {page.wire}, the map, the live streams and the prices on
          one screen, 7 days, no card.
        </p>
      </main>
    </SitePage>
  );
}
