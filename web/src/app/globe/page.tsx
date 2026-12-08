import type { Metadata } from "next";
import Link from "next/link";
import { FontPreload } from "@/app/font-preload";
import { loadSituations } from "@/config/situations";
import { globePlaces } from "@/globe/places";
import { GlobeCanvas } from "./globe-canvas";
import "./globe.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "The globe",
  description: "Every situation on one turning globe.",
  robots: { index: false },
};

export default function GlobePage() {
  const places = globePlaces(loadSituations());
  return (
    <div className="globe-site">
      <FontPreload faces={["barlow-condensed-600", "jetbrains-mono"]} />
      <header className="globe-top">
        <Link
          href="/desk"
          className="globe-brand"
          aria-label="Situation, back to the desk"
        >
          <span className="globe-brand-word">SITUATION</span>
        </Link>
        <span className="globe-rule" aria-hidden="true" />
        <div className="globe-name">
          <h1>The globe</h1>
          <span className="globe-kind">EVERY SITUATION · ONE GLOBE</span>
        </div>
      </header>
      <GlobeCanvas places={places} />
      <footer className="globe-foot">
        Each hotspot is a situation. Click one to open its desk.
      </footer>
    </div>
  );
}
