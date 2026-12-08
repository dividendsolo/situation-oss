import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { loadSituations } from "@/config/situations";
import { issuedDays } from "@/daily/archive";
import { dailyFaq } from "@/daily/faq";
import { issueDay, latestIssue } from "@/daily/issue";
import {
  DAILY_BAR,
  DAILY_COST,
  DAILY_DESCRIPTION,
  DAILY_FIRST,
  DAILY_HOW,
  DAILY_NAME,
  DAILY_PATH,
  DAILY_TITLE,
  dailyDayPath,
  dailySecond,
} from "@/daily/page-copy";
import { dayPlaces } from "@/daily/view";
import { getDb } from "@/db/server";
import { faqJsonLd } from "@/faq/faq";
import { FaqSection } from "@/faq/faq-section";
import { SITE_ID } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import { sharePath } from "@/share/share";
import { DAILY_ZONE } from "@/worker/schedule";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: DAILY_PATH,
  title: DAILY_TITLE,
  description: DAILY_DESCRIPTION,
});

const body = "text-base leading-relaxed text-body";
const h2 = "mt-12 font-display text-2xl font-semibold text-text";
const h3 = "mt-8 font-display text-xl font-semibold text-text";
const row = "flex flex-wrap gap-x-4 border-b border-rule py-2";
const time = "font-mono text-base text-muted";
const navLink = "inline-flex min-h-11 items-center hover:text-amber";

const longDay = (at: Date) =>
  at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: DAILY_ZONE,
  });

const eastern = (at: Date) =>
  at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: DAILY_ZONE,
  });

const utc = (at: Date) => `${at.toISOString().slice(11, 16)} UTC`;

export default async function SituationDaily() {
  const url = `${siteOrigin()}${DAILY_PATH}`;
  const db = getDb();
  const issue = await latestIssue(db, new Date());
  const sentOn = longDay(issue.sentAt);
  const archive = await issuedDays(db);
  const own = archive.find(({ day }) => day === issueDay(issue.sentAt));
  const faq = dailyFaq(url);
  return (
    <SitePage
      bar={DAILY_BAR}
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
          name: DAILY_NAME,
          description: DAILY_DESCRIPTION,
          url,
          dateModified: issue.sentAt.toISOString(),
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <JsonLd data={faqJsonLd(faq)} />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {DAILY_NAME}
        </h1>
        <p className={`mt-6 text-lg ${body}`}>
          {DAILY_FIRST} {dailySecond(loadSituations())}
        </p>
        <p className={`mt-5 ${body}`}>{DAILY_HOW}</p>
        <p className={`mt-5 ${body}`}>{DAILY_COST}</p>
        <p className="mt-6 font-mono text-base uppercase tracking-[0.12em]">
          <Link href="/#week" className={`${navLink} text-amber`}>
            Start the free week
          </Link>
        </p>

        <section>
          <h2 className={h2}>
            The latest issue,{" "}
            {own ? (
              <Link href={dailyDayPath(own.day)} className="hover:text-amber">
                <time dateTime={issue.sentAt.toISOString()}>{sentOn}</time>
              </Link>
            ) : (
              <time dateTime={issue.sentAt.toISOString()}>{sentOn}</time>
            )}
          </h2>
          <p className={`mt-4 ${body}`}>
            The free copy of the issue sent at {eastern(issue.sentAt)} Eastern
            on {sentOn}. Like every free copy it runs one hour behind, so it
            holds the 24 hours to {eastern(issue.coversTo)} Eastern.
          </p>
          {issue.sections.length ? (
            issue.sections.map(({ situation, entries }) => (
              <div key={situation.key}>
                <h3 className={h3}>{situation.name}</h3>
                <ol className="mt-3">
                  {entries.map((entry) => (
                    <li key={entry.id} className={row}>
                      <span className={time}>
                        {utc(entry.postedAt)} · {entry.source}
                      </span>
                      <Link
                        href={sharePath(String(entry.id))}
                        className="text-text hover:text-amber"
                      >
                        {entry.displayText}
                      </Link>
                    </li>
                  ))}
                </ol>
              </div>
            ))
          ) : (
            <p className={`mt-4 ${body}`}>
              No line on the wire made a sound in the 24 hours this issue
              covers, so it held no event.
            </p>
          )}
        </section>

        <FaqSection faq={faq} />

        {archive.length > 0 && (
          <section>
            <h2 className={h2}>Every issue</h2>
            <p className={`mt-4 ${body}`}>
              Each briefing keeps its own page, dated the morning it went out.
            </p>
            <ol className="mt-3">
              {archive.map(({ day, sentAt, sections }) => (
                <li key={day} className={row}>
                  <time dateTime={day} className={time}>
                    {longDay(sentAt)}
                  </time>
                  <Link
                    href={dailyDayPath(day)}
                    className="text-text hover:text-amber"
                  >
                    {dayPlaces(sections)}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}

        <p className={`mt-12 ${body}`}>
          The free week signs you up: your first sign-in turns {DAILY_NAME} on,
          and the next issue arrives at 7 AM Eastern. The same week puts{" "}
          <Link href="/desk" className="text-amber">
            the desk
          </Link>{" "}
          live, with every situation's wire, map and prices on one screen, 7
          days, no card.
        </p>
      </main>
    </SitePage>
  );
}
