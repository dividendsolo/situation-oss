import type { Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { readerState, type Visitor } from "@/desk/visitor";
import { lastKnownStatuses } from "@/youtube/store";
import { BUILD, changelogVersion } from "./build";
import { type Roster, rosterFor, streamersFor, stripFor } from "./data";
import { deskColumns } from "./lines";
import { panelHtml } from "./render";

export type DeskRefresh = {
  panels: Record<string, string>;
  rosters: Record<string, Roster>;
  reader: string;
  strip: string;
  full: boolean;
  build: string;
  changelog: string;
};

export async function deskRefresh(
  db: AnyDatabase,
  situations: Situation[],
  visitor: Visitor,
  now: Date,
  sharedId: number | null = null,
): Promise<DeskRefresh> {
  const { access } = visitor;
  const [columns, strip, live] = await Promise.all([
    deskColumns(db, situations, access, now, sharedId),
    stripFor(db, now, visitor.person?.id ?? null),
    lastKnownStatuses(db),
  ]);
  const context = { live: access.live, ask: access.ask, now };
  const streamers = streamersFor(access, live);
  return {
    panels: Object.fromEntries(
      situations.map((situation) => [
        situation.key,
        panelHtml(
          columns.get(situation.key) ?? { visible: [], locked: [] },
          context,
        ),
      ]),
    ),
    rosters: Object.fromEntries(
      situations.map((situation) => [
        situation.key,
        rosterFor(situation, access, live, streamers),
      ]),
    ),
    reader: readerState(visitor),
    strip,
    full: access.live,
    build: BUILD,
    changelog: changelogVersion(),
  };
}
