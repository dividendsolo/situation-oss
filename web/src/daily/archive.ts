import { desc, eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { type DailyIssueSection, dailyIssues } from "@/db/schema";
import { type Issue, issueAt, issueDay, issueOn } from "./issue";

export const ARCHIVE_DAYS = 90;
export const ARCHIVE_PER_RUN = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

export type IssuedDay = {
  day: string;
  sentAt: Date;
  sections: DailyIssueSection[];
};

export const storedSections = (issue: Issue): DailyIssueSection[] =>
  issue.sections.map(({ situation, entries }) => ({
    situation: situation.key,
    entries: entries.map(({ id, source, postedAt, displayText }) => ({
      id,
      source,
      postedAt: postedAt.toISOString(),
      displayText,
    })),
  }));

export async function storeIssue(db: AnyDatabase, issue: Issue) {
  const sections = storedSections(issue);
  if (sections.length === 0) return null;
  const day = issueDay(issue.sentAt);
  const sentAt = issue.sentAt;
  await db
    .insert(dailyIssues)
    .values({ day, sentAt, sections })
    .onConflictDoUpdate({ target: dailyIssues.day, set: { sentAt, sections } });
  return day;
}

export async function readIssuedDay(
  db: AnyDatabase,
  day: string,
): Promise<IssuedDay | null> {
  const [row] = await db
    .select()
    .from(dailyIssues)
    .where(eq(dailyIssues.day, day))
    .limit(1);
  return row ?? null;
}

export const issuedDays = (db: AnyDatabase): Promise<IssuedDay[]> =>
  db.select().from(dailyIssues).orderBy(desc(dailyIssues.day));

export async function recordMissingDays(
  db: AnyDatabase,
  now: Date,
  { days = ARCHIVE_DAYS, perRun = ARCHIVE_PER_RUN } = {},
): Promise<{ recorded: string[] }> {
  const known = new Set(
    (await db.select({ day: dailyIssues.day }).from(dailyIssues)).map(
      ({ day }) => day,
    ),
  );
  const latest = issueAt(now);
  const recorded: string[] = [];
  for (let back = 0; back < days && recorded.length < perRun; back += 1) {
    const day = issueDay(new Date(latest.getTime() - back * DAY_MS));
    if (known.has(day)) continue;
    const issue = await issueOn(db, day);
    if (!issue) continue;
    const stored = await storeIssue(db, issue);
    if (stored) recorded.push(stored);
  }
  return { recorded };
}
