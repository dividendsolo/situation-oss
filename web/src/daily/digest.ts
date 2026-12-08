import { and, eq, gte, isNotNull, lte } from "drizzle-orm";
import { accessFor, readerNow } from "@/access/access";
import type { Situation } from "@/config/situations";
import { loadMapSituation } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { headlines, people } from "@/db/schema";
import { type DailyEntry, type DailySection, renderDaily } from "@/mail/daily";
import type { SendMail } from "@/mail/mailer";
import { hittablePlaces, type Place, readLine } from "@/map/board";
import { held, withReading } from "@/wire/classifier";
import { homeFor, routingTitle } from "@/wire/home";
import type { SoundName } from "@/wire/sound";
import type { SameStory } from "./jev";

export const DIGEST_HOURS = 24;
export const MAX_PER_SITUATION = 5;

const WEIGHTS: Partial<Record<SoundName, number>> = {
  missile: 5,
  jets: 4,
  drone: 3,
  siren: 3,
  airdefense: 3,
  explosion: 2,
  gunfire: 1,
  internet: 1,
  gps: 1,
  cyber: 1,
  ew: 1,
};

type Ranked = DailyEntry & { weight: number };

export function normalizeText(text: string) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    .replace(/\bb(?:reaking)?:\s*/gi, "")
    .replace(/[\p{P}$+<=>^`|~]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function memoized(sameStory: SameStory): SameStory {
  const answers = new Map<string, Promise<boolean | null>>();
  return (a, b) => {
    const key = JSON.stringify([a, b]);
    let answer = answers.get(key);
    if (!answer) {
      answer = sameStory(a, b);
      answers.set(key, answer);
    }
    return answer;
  };
}

async function dedupe(ranked: Ranked[], sameStory: SameStory) {
  const kept: Ranked[] = [];
  for (const candidate of ranked) {
    if (kept.length >= MAX_PER_SITUATION) break;
    const text = candidate.displayText;
    if (
      kept.some((k) => normalizeText(k.displayText) === normalizeText(text))
    ) {
      continue;
    }
    let same = false;
    for (const k of kept) {
      if ((await sameStory(text, k.displayText)) === true) {
        same = true;
        break;
      }
    }
    if (!same) kept.push(candidate);
  }
  return kept;
}

export async function collectSections(
  db: AnyDatabase,
  situations: Situation[],
  windowEnd: Date,
  sameStory: SameStory,
): Promise<DailySection[]> {
  const cutoff = new Date(windowEnd.getTime() - DIGEST_HOURS * 60 * 60 * 1000);
  const lines = await db
    .select()
    .from(headlines)
    .where(
      and(gte(headlines.postedAt, cutoff), lte(headlines.postedAt, windowEnd)),
    );
  const byHome = new Map<string, Ranked[]>();
  const places = new Map<string, Place[]>();
  const placesFor = (key: string) => {
    let found = places.get(key);
    if (!found) {
      found = hittablePlaces(loadMapSituation(key)?.map);
      places.set(key, found);
    }
    return found;
  };
  for (const line of lines) {
    if (held(line, windowEnd)) continue;
    const home = homeFor(situations, line);
    if (!home) continue;
    const { event } = readLine(withReading(line), placesFor(home.key));
    const first = event.sounds[0];
    if (event.suppressed || !first) continue;
    const entries = byHome.get(home.key) ?? [];
    entries.push({
      id: line.id,
      source: line.source,
      postedAt: line.postedAt,
      displayText: routingTitle(line),
      weight: WEIGHTS[first] ?? 0,
    });
    byHome.set(home.key, entries);
  }
  const sections: DailySection[] = [];
  for (const situation of situations) {
    const ranked = (byHome.get(situation.key) ?? []).sort(
      (a, b) =>
        b.weight - a.weight || b.postedAt.getTime() - a.postedAt.getTime(),
    );
    const entries = await dedupe(ranked, sameStory);
    if (entries.length > 0) {
      sections.push({
        situation,
        entries: entries.map(({ weight: _, ...entry }) => entry),
      });
    }
  }
  return sections;
}

export async function sendDaily({
  db,
  situations,
  sendMail,
  sameStory,
  baseURL,
  now,
}: {
  db: AnyDatabase;
  situations: Situation[];
  sendMail: SendMail;
  sameStory: SameStory;
  baseURL: string;
  now: Date;
}) {
  const recipients = await db
    .select()
    .from(people)
    .where(
      and(eq(people.dailySubscribed, true), isNotNull(people.confirmedAt)),
    );
  const result = { recipients: recipients.length, sent: 0, failed: 0 };
  if (recipients.length === 0) return result;
  const ask = memoized(sameStory);
  const windows = new Map<number, Promise<DailySection[]>>();
  const sectionsFor = (end: Date) => {
    let sections = windows.get(end.getTime());
    if (!sections) {
      sections = collectSections(db, situations, end, ask);
      windows.set(end.getTime(), sections);
    }
    return sections;
  };
  for (const person of recipients) {
    const access = accessFor(person, now);
    const sections = await sectionsFor(readerNow(access, now));
    if (sections.length === 0) continue;
    const mail = renderDaily({
      reader: {
        unsubscribeToken: person.unsubscribeToken,
        paid: access.state === "lifetime" || access.state === "subscription",
      },
      sections,
      now,
      baseURL,
    });
    try {
      await sendMail({ to: person.email, ...mail });
      result.sent += 1;
    } catch (error) {
      result.failed += 1;
      console.warn(
        `[daily] failed to deliver to person ${person.id}: ${(error as Error).message}`,
      );
    }
  }
  return result;
}
