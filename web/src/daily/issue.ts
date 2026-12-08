import { accessFor, readerNow } from "@/access/access";
import { loadSituations } from "@/config/situations";
import type { AnyDatabase } from "@/db/database";
import { ANONYMOUS_GET, guestCopy } from "@/guest-cache/guest";
import type { DailySection } from "@/mail/daily";
import { zonedAt, zonedParts } from "@/time/zoned";
import { DAILY_SEND_HOUR, DAILY_ZONE } from "@/worker/schedule";
import { collectSections } from "./digest";
import type { SameStory } from "./jev";

export type Issue = {
  sentAt: Date;
  coversTo: Date;
  sections: DailySection[];
};

const textOnly: SameStory = async () => null;

const MINUTE_MS = 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

const DAY_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function issueAt(now: Date) {
  const today = zonedParts(now, DAILY_ZONE);
  const sentToday = zonedAt(
    today.year,
    today.month,
    today.day,
    DAILY_SEND_HOUR,
    DAILY_ZONE,
  );
  if (sentToday.getTime() <= now.getTime()) return sentToday;
  return zonedAt(
    today.year,
    today.month,
    today.day - 1,
    DAILY_SEND_HOUR,
    DAILY_ZONE,
  );
}

export function issueDay(sentAt: Date) {
  const parts = zonedParts(sentAt, DAILY_ZONE);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function sentAtOn(day: string) {
  const match = DAY_SHAPE.exec(day);
  if (!match) return null;
  const [, year, month, date] = match;
  const sentAt = zonedAt(
    Number(year),
    Number(month),
    Number(date),
    DAILY_SEND_HOUR,
    DAILY_ZONE,
  );
  return issueDay(sentAt) === day ? sentAt : null;
}

async function build(db: AnyDatabase, now: Date): Promise<Issue> {
  const sentAt = issueAt(now);
  const coversTo = readerNow(accessFor(null, sentAt), sentAt);
  const sections = await collectSections(
    db,
    loadSituations(),
    coversTo,
    textOnly,
  );
  return { sentAt, coversTo, sections };
}

export function issueOn(db: AnyDatabase, day: string): Promise<Issue | null> {
  const sentAt = sentAtOn(day);
  if (!sentAt) return Promise.resolve(null);
  return build(db, new Date(sentAt.getTime() + MINUTE_MS));
}

export const latestIssue = (db: AnyDatabase, now: Date): Promise<Issue> =>
  guestCopy("/situation-daily", now, ANONYMOUS_GET, () => build(db, now));
