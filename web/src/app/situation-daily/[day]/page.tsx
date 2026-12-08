import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthorByline } from "@/about/byline";
import { BreadcrumbTrail } from "@/app/breadcrumbs";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { type IssuedDay, issuedDays } from "@/daily/archive";
import {
  DAILY_BAR,
  DAILY_NAME,
  DAILY_PATH,
  dailyDayCrumbs,
  dailyDayDescription,
  dailyDayHeading,
  dailyDayJsonLd,
  dailyDayLong,
  dailyDayMetadata,
  dailyDayPath,
  dailyLinePath,
  dailyMapPath,
} from "@/daily/page-copy";
import { nearbyIssues, sharingIssues } from "@/daily/related";
import { dayPlaces, readShownDay } from "@/daily/view";
import { getDb } from "@/db/server";
import { DAILY_ZONE } from "@/worker/schedule";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ day: string }> };

const GUEST_DELAY_MS = 60 * 60 * 1000;

const body = "text-base leading-relaxed text-body";
const h2 = "mt-12 font-display text-2xl font-semibold text-text";
const row = "flex flex-wrap gap-x-4 border-b border-rule py-2";
const time = "font-mono text-base text-muted";
const navLink = "inline-flex min-h-11 items-center hover:text-amber";

const eastern = (at: Date) =>
  at.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: DAILY_ZONE,
  });

const utc = (at: Date) => `${at.toISOString().slice(11, 16)} UTC`;

const issueRows = (issues: IssuedDay[]) =>
  issues.map((issue) => (
    <li key={issue.day} className={row}>
      <time dateTime={issue.day} className={time}>
        {dailyDayLong(issue.day)}
      </time>
      <Link
        href={dailyDayPath(issue.day)}
        className="text-text hover:text-amber"
      >
        {dayPlaces(issue.sections)}
      </Link>
    </li>
  ));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { day } = await params;
  const shown = await readShownDay(getDb(), day);
  if (!shown) return { title: DAILY_NAME };
  return dailyDayMetadata(day, shown);
}

export default async function SituationDailyDay({ params }: Props) {
  const { day } = await params;
  const shown = await readShownDay(getDb(), day);
  if (!shown) notFound();
  const archive = await issuedDays(getDb());
  const nearby = nearbyIssues(archive, day);
  const sharing = sharingIssues(archive, day);
  const url = `${siteOrigin()}${dailyDayPath(day)}`;
  const heading = dailyDayHeading(day, shown.places);
  const description = dailyDayDescription(day, shown.events, shown.places);
  const coversTo = new Date(shown.sentAt.getTime() - GUEST_DELAY_MS);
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
        data={dailyDayJsonLd({
          site: siteOrigin(),
          url,
          heading,
          description,
          sentAt: shown.sentAt,
        })}
      />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <div className="mb-4">
          <BreadcrumbTrail site={siteOrigin()} trail={dailyDayCrumbs(day)} />
        </div>
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {heading}
        </h1>
        <div className="mt-4">
          <AuthorByline />
        </div>
        <p className={`mt-6 text-lg ${body}`}>
          The free copy of the {DAILY_NAME} issue sent at{" "}
          {eastern(shown.sentAt)} Eastern on {dailyDayLong(day)}. Like every
          free copy it runs one hour behind, so it holds the 24 hours to{" "}
          {eastern(coversTo)} Eastern, every line linked to its situation's live
          page.
        </p>
        <p className="mt-6 font-mono text-base uppercase tracking-[0.12em]">
          <Link href="/#week" className={`${navLink} text-amber`}>
            Start the free week
          </Link>
        </p>

        {shown.sections.map(({ situation, entries }) => (
          <section key={situation.key}>
            <h2 className={h2}>
              <Link
                href={dailyMapPath(situation.key)}
                className="hover:text-amber"
              >
                {situation.name}
              </Link>
            </h2>
            <ol className="mt-3">
              {entries.map((entry) => (
                <li key={entry.id} className={row}>
                  <span className={time}>
                    {utc(entry.postedAt)} · {entry.source}
                  </span>
                  <Link
                    href={dailyLinePath(situation.key, entry.id)}
                    className="text-text hover:text-amber"
                  >
                    {entry.displayText}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {nearby.length > 0 && (
          <section>
            <h2 className={h2}>Issues before and after</h2>
            <ol className="mt-3">{issueRows(nearby)}</ol>
          </section>
        )}

        {sharing.length > 0 && (
          <section>
            <h2 className={h2}>Issues that share a situation</h2>
            <ol className="mt-3">{issueRows(sharing)}</ol>
          </section>
        )}

        <p className={`mt-12 ${body}`}>
          Every issue keeps its own page:{" "}
          <Link href={DAILY_PATH} className="text-amber">
            the {DAILY_NAME} archive
          </Link>{" "}
          lists them newest first. The free week signs you up: your first
          sign-in turns {DAILY_NAME} on, and the next issue arrives at 7 AM
          Eastern.
        </p>
      </main>
    </SitePage>
  );
}
