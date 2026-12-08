import { beforeEach, describe, expect, it } from "vitest";
import { headlines } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { testDatabase } from "@/test/database";
import {
  ARCHIVE_DAYS,
  ARCHIVE_PER_RUN,
  issuedDays,
  readIssuedDay,
  recordMissingDays,
  storeIssue,
} from "./archive";
import { issueDay, issueOn, sentAtOn } from "./issue";

type Db = Awaited<ReturnType<typeof testDatabase>>;

let db: Db;
let seq = 0;

const line = async (title: string, postedAt: string) => {
  seq += 1;
  await db.insert(headlines).values({
    url: `https://example.com/archive/${seq}`,
    title,
    source: "@PressTV",
    postedAt: new Date(postedAt),
    fetchedAt: new Date(postedAt),
  });
};

const issueFor = async (day: string) => {
  const issue = await issueOn(db, day);
  if (!issue) throw new Error(`${day} held no issue to store`);
  return issue;
};

const NOW = new Date("2026-11-25T15:00:00Z");

beforeEach(async () => {
  db = await testDatabase();
  forgetGuestCopies();
});

describe("the day a briefing is dated", () => {
  it("names the New York day of the 7 AM send, even late in the evening", () => {
    expect(issueDay(new Date("2026-11-24T12:00:00Z"))).toBe("2026-11-24");
    expect(issueDay(new Date("2026-11-25T02:00:00Z"))).toBe("2026-11-24");
  });

  it("turns a day back into the 7 AM Eastern instant it went out at", () => {
    expect(sentAtOn("2026-11-24")?.toISOString()).toBe(
      "2026-11-24T12:00:00.000Z",
    );
    expect(sentAtOn("2026-07-04")?.toISOString()).toBe(
      "2026-07-04T11:00:00.000Z",
    );
  });

  it("refuses a day that is not a day", () => {
    for (const nonsense of [
      "2026-2-4",
      "2026-02-31",
      "2026-13-01",
      "24 November 2026",
      "2026-11-24T12:00:00Z",
      "",
    ]) {
      expect(sentAtOn(nonsense), nonsense).toBeNull();
    }
  });

  it("leans on the digest's own window, one hour behind the send", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await line("Russia launches missiles at Kyiv", "2026-11-24T13:00:00Z");

    const issue = await issueOn(db, "2026-11-24");

    expect(issue?.sentAt.toISOString()).toBe("2026-11-24T12:00:00.000Z");
    expect(issue?.coversTo.toISOString()).toBe("2026-11-24T11:00:00.000Z");
    const titles = issue?.sections.flatMap(({ entries }) =>
      entries.map(({ displayText }) => displayText),
    );
    expect(titles).toEqual(["Iran launches missiles at Haifa"]);
  });

  it("answers nothing for a day that is not a day", async () => {
    expect(await issueOn(db, "yesterday")).toBeNull();
  });

  it("holds no event for a day the wire stayed quiet on", async () => {
    expect((await issueOn(db, "2026-11-24"))?.sections).toEqual([]);
  });
});

describe("the archive of sent briefings", () => {
  it("keeps the day as it went out, entry by entry", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    expect(await storeIssue(db, await issueFor("2026-11-24"))).toBe(
      "2026-11-24",
    );

    const stored = await readIssuedDay(db, "2026-11-24");
    expect(stored?.day).toBe("2026-11-24");
    expect(stored?.sentAt.toISOString()).toBe("2026-11-24T12:00:00.000Z");
    expect(stored?.sections.map(({ situation }) => situation)).toEqual([
      "hormuz",
    ]);
    const [entry] = stored?.sections[0]?.entries ?? [];
    expect(entry).toEqual({
      id: expect.any(Number),
      source: "@PressTV",
      postedAt: "2026-11-24T10:30:00.000Z",
      displayText: "Iran launches missiles at Haifa",
    });
  });

  it("keeps one row a day, so a rerun replaces the day instead of doubling it", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await storeIssue(db, await issueFor("2026-11-24"));

    await line("Iran launches missiles at Eilat", "2026-11-24T05:30:00Z");
    await storeIssue(db, await issueFor("2026-11-24"));

    const days = await issuedDays(db);
    expect(days.map(({ day }) => day)).toEqual(["2026-11-24"]);
    const entries = (await readIssuedDay(db, "2026-11-24"))?.sections[0]
      ?.entries;
    expect(entries?.map(({ displayText }) => displayText)).toContain(
      "Iran launches missiles at Eilat",
    );
  });

  it("never stores a day whose 24 hours held no event", async () => {
    await line("Iran says tanker traffic is normal", "2026-11-24T10:30:00Z");
    const issue = await issueFor("2026-11-24");

    expect(issue.sections).toEqual([]);
    expect(await storeIssue(db, issue)).toBeNull();
    expect(await issuedDays(db)).toEqual([]);
  });

  it("answers the stored days, newest first, and nothing for a day it never sent", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-23T10:30:00Z");
    await line("Iran launches missiles at Eilat", "2026-11-24T10:30:00Z");
    for (const day of ["2026-11-23", "2026-11-24"]) {
      await storeIssue(db, await issueFor(day));
    }

    expect((await issuedDays(db)).map(({ day }) => day)).toEqual([
      "2026-11-24",
      "2026-11-23",
    ]);
    expect(await readIssuedDay(db, "2026-11-22")).toBeNull();
  });
});

describe("recording the days behind the archive", () => {
  it("walks the wire backwards from the last send", async () => {
    expect(ARCHIVE_DAYS).toBeGreaterThanOrEqual(28);
    expect(ARCHIVE_PER_RUN).toBeLessThanOrEqual(ARCHIVE_DAYS);
  });

  it("records a day the wire held an event in, and leaves the quiet day out", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");

    const run = await recordMissingDays(db, NOW, { days: 2 });

    expect(run.recorded).toEqual(["2026-11-24"]);
    expect((await issuedDays(db)).map(({ day }) => day)).toEqual([
      "2026-11-24",
    ]);
  });

  it("never records the same day twice", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await recordMissingDays(db, NOW, { days: 2 });

    expect((await recordMissingDays(db, NOW, { days: 2 })).recorded).toEqual(
      [],
    );
    expect(await issuedDays(db)).toHaveLength(1);
  });

  it("stops at the day it is told, and leaves the rest for the runs after it", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-22T10:30:00Z");
    await line("Iran launches missiles at Eilat", "2026-11-23T10:30:00Z");
    await line("Iran launches missiles at Dimona", "2026-11-24T10:30:00Z");

    const first = await recordMissingDays(db, NOW, { days: 4, perRun: 2 });
    expect(first.recorded).toEqual(["2026-11-24", "2026-11-23"]);

    const second = await recordMissingDays(db, NOW, { days: 4, perRun: 2 });
    expect(second.recorded).toEqual(["2026-11-22"]);

    const third = await recordMissingDays(db, NOW, { days: 4, perRun: 2 });
    expect(third.recorded).toEqual([]);
    expect((await issuedDays(db)).map(({ day }) => day)).toEqual([
      "2026-11-24",
      "2026-11-23",
      "2026-11-22",
    ]);
  });

  it("looks no further back than the days it is given", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-20T10:30:00Z");

    expect((await recordMissingDays(db, NOW, { days: 4 })).recorded).toEqual(
      [],
    );
    expect((await recordMissingDays(db, NOW, { days: 6 })).recorded).toEqual([
      "2026-11-20",
    ]);
  });

  it("sends the same briefing the page shows, not a fresh reading of it", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await recordMissingDays(db, NOW, { days: 2 });

    await line("Iran launches missiles at Eilat", "2026-11-24T11:30:00Z");

    const stored = await readIssuedDay(db, "2026-11-24");
    const entries = stored?.sections.flatMap(({ entries }) => entries) ?? [];
    expect(entries.map(({ displayText }) => displayText)).toEqual([
      "Iran launches missiles at Haifa",
    ]);
  });
});
