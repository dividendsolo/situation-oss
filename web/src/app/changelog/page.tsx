import type { Metadata } from "next";
import Link from "next/link";
import { AuthorByline } from "@/about/byline";
import { AccountMenu } from "@/app/desk/account-menu";
import { JsonLd } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { entryCount, readChangelog } from "@/changelog/log";
import { currentVisitor } from "@/desk/visitor";
import { SITE_ID, SITUATION_URL } from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import { ChangelogRail } from "./changelog-rail";
import "./changelog.css";

const CHANGELOG_TITLE =
  "Changelog: every update to the live world map · Situation";

const CHANGELOG_DESCRIPTION =
  "Every change to Situation, newest first: what landed on the desk, the map and the wire, and the day it shipped.";

export const metadata: Metadata = publicPageMetadata({
  path: "/changelog",
  title: CHANGELOG_TITLE,
  description: CHANGELOG_DESCRIPTION,
});
export const dynamic = "force-dynamic";

export default async function Changelog() {
  const log = readChangelog();
  const visitor = await currentVisitor(new Date());
  return (
    <SitePage
      bar="CHANGE LOG // NEWEST FIRST // EVERY SHIP THAT CHANGES WHAT YOU SEE"
      nav={
        <span className="changelog-nav">
          <Link href="/desk" className="changelog-ghost">
            Back to the desk
          </Link>
          {visitor.person ? (
            <AccountMenu
              person={visitor.person}
              access={visitor.access}
              tester={visitor.tester}
              viewAs={visitor.viewAs}
            />
          ) : null}
        </span>
      }
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Changelog",
          description: CHANGELOG_DESCRIPTION,
          url: `${SITUATION_URL}/changelog`,
          dateModified: log[0]?.day,
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <main className="changelog2">
        <aside className="changelog-side">
          <h1>What&apos;s new</h1>
          <AuthorByline />
          <ChangelogRail days={log.map((release) => release.day)} />
        </aside>
        <div className="changelog-list">
          {log.map((release) => (
            <section
              className="changelog-release"
              id={`d-${release.day}`}
              key={release.day}
            >
              <header>
                <h2>{release.day}</h2>
                <span className="changelog-count">
                  {entryCount(release.entries.length)}
                </span>
              </header>
              <ul>
                {release.entries.map((entry) => (
                  <li key={entry}>
                    <span>{entry}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </SitePage>
  );
}
