import type { Metadata } from "next";
import Link from "next/link";
import { FontPreload } from "@/app/font-preload";
import { footLines } from "@/clock/format";
import { loadClockReadings } from "@/clock/readings";
import {
  CLOCK_DESCRIPTION,
  CLOCK_HEADING,
  CLOCK_PATH,
  CLOCK_TITLE,
} from "@/clock/seo";
import { getDb } from "@/db/server";
import { publicPageMetadata } from "@/seo/page-metadata";
import { ClockGrid } from "./clock-grid";
import { UtcClock } from "./utc-clock";
import "./clock.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: CLOCK_PATH,
  title: CLOCK_TITLE,
  description: CLOCK_DESCRIPTION,
});

const SCOPE = (
  <span className="clock-scope" aria-hidden="true">
    <span className="clock-scope-sweep" />
    {[0, 1, 2, 3].map((i) => (
      <span key={i} className={`clock-scope-blip b${i}`} />
    ))}
  </span>
);

export default async function ClockPage() {
  const readings = await loadClockReadings(getDb(), new Date());
  const [lead, span] = footLines(readings);
  return (
    <div className="clock-site">
      <FontPreload faces={["jetbrains-mono", "barlow-condensed-600"]} />
      <header className="clock-top">
        <Link
          href="/desk"
          className="clock-brand"
          aria-label="Situation, back to the desk"
        >
          {SCOPE}
          <span className="clock-brand-word">SITUATION</span>
        </Link>
        <span className="clock-rule" aria-hidden="true" />
        <div className="clock-name">
          <h1>{CLOCK_HEADING}</h1>
          <span className="clock-kind">THE CLOCK · TREASURY</span>
        </div>
        <div className="clock-right">
          <span className="clock-utc">
            UTC <UtcClock />
          </span>
          <Link href="/desk" className="clock-desk" title="Back to the desk">
            THE DESK
          </Link>
        </div>
      </header>
      <ClockGrid readings={readings} />
      <footer className="clock-foot">
        <span>{lead}</span>
        <span>{span}</span>
      </footer>
    </div>
  );
}
