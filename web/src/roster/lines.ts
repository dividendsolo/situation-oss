import { and, asc, gte, inArray, lte } from "drizzle-orm";
import { loadMapSituation, type Situation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines } from "@/db/schema";
import { hittablePlaces, type Place } from "@/map/board";
import { homeFor } from "@/wire/home";
import { type MapEvent, mapEvents } from "./events";
import type { Member } from "./members";

export type RosterLine = {
  id: number;
  memberId: string;
  title: string;
  source: string;
  postedAt: Date;
  situation: string | null;
  events: MapEvent[];
  quoteAuthor: string | null;
  quoteText: string | null;
};

const placesByKey = new Map<string, Place[]>();

export function placesFor(key: string | null): Place[] {
  if (!key) return [];
  const known = placesByKey.get(key);
  if (known) return known;
  const places = hittablePlaces(loadMapSituation(key)?.map ?? null);
  placesByKey.set(key, places);
  return places;
}

export async function rosterLines(
  db: AnyDatabase,
  members: Member[],
  situations: Situation[],
  since: Date,
  until: Date,
): Promise<RosterLine[]> {
  const bySource = new Map(members.map((member) => [member.source, member.id]));
  const rows = await db
    .select()
    .from(headlines)
    .where(and(gte(headlines.postedAt, since), lte(headlines.postedAt, until)))
    .orderBy(asc(headlines.postedAt), asc(headlines.id));
  const lines: RosterLine[] = [];
  for (const row of rows) {
    const memberId = bySource.get(row.source);
    if (!memberId) continue;
    const home = homeFor(situations, row);
    lines.push({
      id: row.id,
      memberId,
      title: row.title,
      source: row.source,
      postedAt: row.postedAt,
      situation: home?.key ?? null,
      events: mapEvents(row.title, placesFor(home?.key ?? null)),
      quoteAuthor: row.quoteAuthor,
      quoteText: row.quoteText,
    });
  }
  return lines;
}

export async function memberFirstSeen(
  db: AnyDatabase,
  members: Member[],
): Promise<Map<string, Date>> {
  const sources = members.map((member) => member.source);
  if (sources.length === 0) return new Map();
  const rows = await db
    .select({ source: headlines.source, postedAt: headlines.postedAt })
    .from(headlines)
    .where(inArray(headlines.source, sources))
    .orderBy(asc(headlines.postedAt), asc(headlines.id));
  const first = new Map<string, Date>();
  const bySource = new Map(members.map((member) => [member.source, member.id]));
  for (const row of rows) {
    const memberId = bySource.get(row.source);
    if (!memberId || first.has(memberId)) continue;
    first.set(memberId, row.postedAt);
  }
  return first;
}
