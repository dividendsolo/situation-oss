import { cookies } from "next/headers";
import { loadMarkets, loadSituations } from "@/config/situations";
import { getDb } from "@/db/server";
import type { Visitor } from "@/desk/visitor";
import { guestCopy } from "@/guest-cache/guest";
import { LANDING_QUERY_KEYS } from "@/guest-cache/routes";
import { tapeFor, teasersFor, wireCountFor } from "@/landing/landing";
import { monitorFor } from "@/landing/monitor";
import { landingFaqJsonLd, landingJsonLd } from "@/landing/seo";
import {
  FLASH_ALERT,
  FLASH_EMAIL,
  readFlashAlert,
  readFlashEmail,
} from "@/session/flash";
import { FontPreload } from "../font-preload";
import { JsonLd, siteOrigin } from "../site-head";
import { LandingView, type Query } from "./landing-view";

const PATH = "/";

type CopyProps = {
  query: Query;
  now: Date;
  visitor: Visitor;
  flashEmail: string;
  flashAlert: string;
};

async function landingCopy({
  query,
  now,
  visitor,
  flashEmail,
  flashAlert,
}: CopyProps) {
  const situations = loadSituations();
  const db = getDb();
  const [tape, teasers, monitor, wire] = await Promise.all([
    tapeFor(db, loadMarkets(), now),
    teasersFor(db, situations, now),
    monitorFor(db, situations, now),
    wireCountFor(db, situations, now),
  ]);
  return (
    <LandingView
      query={query}
      now={now}
      visitor={visitor}
      situations={situations}
      tape={tape}
      teasers={teasers}
      monitor={monitor}
      wire={wire}
      flashEmail={flashEmail}
      flashAlert={flashAlert}
      site={siteOrigin()}
    />
  );
}

export async function LandingPage({
  query,
  now,
  visitor,
}: {
  query: Query;
  now: Date;
  visitor: Visitor;
}) {
  const jar = await cookies();
  const body = await guestCopy(
    PATH,
    now,
    {
      method: "GET",
      live: visitor.access.live,
      signedIn: visitor.person !== null,
      query,
      readKeys: LANDING_QUERY_KEYS,
      cookies: jar,
    },
    () =>
      landingCopy({
        query,
        now,
        visitor,
        flashEmail: readFlashEmail(jar.get(FLASH_EMAIL)?.value),
        flashAlert: readFlashAlert(jar.get(FLASH_ALERT)?.value),
      }),
  );
  return (
    <>
      <FontPreload faces={["barlow-condensed-700"]} />
      <JsonLd data={landingJsonLd()} />
      <JsonLd data={landingFaqJsonLd(now)} />
      {body}
    </>
  );
}
