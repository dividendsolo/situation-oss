import type { Metadata } from "next";
import { EmbedViewGoal } from "@/analytics/embed-view-goal";
import { trackedSite } from "@/analytics/tracker";
import { loadClockReadings } from "@/clock/readings";
import { getDb } from "@/db/server";
import { ClockGrid } from "../clock-grid";
import "../clock.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Debt Clock · Situation",
  robots: { index: false, follow: true },
};

export default async function ClockEmbedPage() {
  const readings = await loadClockReadings(getDb(), new Date());
  return (
    <div className="clock-site clock-embed">
      <EmbedViewGoal embed="clock" site={trackedSite()} />
      <ClockGrid readings={readings} />
    </div>
  );
}
