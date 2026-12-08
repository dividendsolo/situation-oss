import { renderToStaticMarkup } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { situationsConfigPath } from "@/config/situations";
import { storeIssue } from "@/daily/archive";
import { issueOn } from "@/daily/issue";
import { dailyIssues, headlines } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { testDatabase } from "@/test/database";
import SituationDaily, { metadata } from "./page";

const { configReads } = vi.hoisted(() => ({ configReads: [] as string[] }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  const reading = (actual.readFileSync as (...args: unknown[]) => unknown).bind(
    actual,
  );
  return {
    ...actual,
    readFileSync: (...args: unknown[]) => {
      configReads.push(String(args[0]));
      return reading(...args);
    },
  };
});

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;
let seq = 0;

const ORIGIN = "https://situation.dividendsolo.com";

const line = async (title: string, postedAt: string) => {
  seq += 1;
  await db.insert(headlines).values({
    url: `https://example.com/${seq}`,
    title,
    source: "@a",
    postedAt: new Date(postedAt),
    fetchedAt: new Date(postedAt),
  });
};

const stored = async (day: string) => {
  const issue = await issueOn(db, day);
  if (!issue) throw new Error(`${day} held no issue`);
  await storeIssue(db, issue);
};

const render = async (now: string) => {
  vi.setSystemTime(new Date(now));
  return renderToStaticMarkup(await SituationDaily());
};

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const jsonLd = (html: string) =>
  JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ??
      "{}",
  );

const issueHeadings = (html: string) =>
  [
    ...html
      .slice(html.indexOf("<main"))
      .matchAll(/<section[^>]*>([\s\S]*?)<\/section>/g),
  ].reduce(
    (count, section) => count + (section[1].match(/<h3/g)?.length ?? 0),
    0,
  );

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  forgetGuestCopies();
  await db.delete(headlines);
  await db.delete(dailyIssues);
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Situation Daily page", () => {
  it("says what Situation Daily is in its first two sentences", async () => {
    const html = await render("2026-11-17T15:00:00Z");
    const main = text(html.slice(html.indexOf("<h1")));
    const [first, second] = main
      .replace(/^Situation Daily /, "")
      .split(/(?<=\.) /);
    expect(first).toBe(
      "Situation Daily is a daily geopolitical briefing by email, sent at 7 AM Eastern to every Situation account.",
    );
    expect(second).toContain("five events");
    expect(second).toContain("Iran / Strait of Hormuz");
    expect(second).toContain("Ukraine / Russia");
    expect(String(metadata.title).toLowerCase()).toContain(
      "daily geopolitical briefing",
    );
    expect(String(metadata.description)).toContain("Situation Daily");
  });

  it("shows the free copy of the last issue, an hour behind, dated the morning it went out", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-17T10:30:00Z");
    await line("Russia launches missiles at Kyiv", "2026-11-16T20:00:00Z");
    await line("Iran launches missiles at Eilat", "2026-11-17T11:30:00Z");
    await line("Iran launches missiles at Dimona", "2026-11-17T13:00:00Z");
    await line("Iran launches missiles at Acre", "2026-11-16T10:00:00Z");

    const html = await render("2026-11-17T15:00:00Z");

    expect(html).toContain("Iran launches missiles at Haifa");
    expect(html).toContain("Russia launches missiles at Kyiv");
    expect(html).not.toContain("Eilat");
    expect(html).not.toContain("Dimona");
    expect(html).not.toContain("Acre");
    expect(text(html)).toContain("17 November 2026");
    expect(html).toContain('dateTime="2026-11-17T12:00:00.000Z"');
    expect(html).toMatch(/href="\/s\/\d+"/);
  });

  it("before 7 AM Eastern, still shows the issue of the morning before", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-16T10:30:00Z");
    await line("Iran launches missiles at Eilat", "2026-11-17T10:30:00Z");

    const html = await render("2026-11-17T11:30:00Z");

    expect(html).toContain("Haifa");
    expect(html).not.toContain("Eilat");
    expect(text(html)).toContain("16 November 2026");
    expect(jsonLd(html).dateModified).toBe("2026-11-16T12:00:00.000Z");
  });

  it("says so when the issue held no event", async () => {
    const html = await render("2026-11-17T15:00:00Z");
    expect(text(html)).toContain("No line on the wire made a sound");
  });

  it("names itself to a search engine, dated the issue it shows", async () => {
    const html = await render("2026-07-01T15:00:00Z");
    expect(metadata.alternates?.canonical).toBe("/situation-daily");
    const page = jsonLd(html);
    expect(page["@type"]).toBe("WebPage");
    expect(page.url).toBe(`${ORIGIN}/situation-daily`);
    expect(page.dateModified).toBe("2026-07-01T11:00:00.000Z");
  });

  it("sends a reader to the free week, which turns the email on", async () => {
    const html = await render("2026-11-17T15:00:00Z");
    expect(html).toContain('href="/#week"');
  });

  it("answers the buyer's question on the page and in FAQPage markup", async () => {
    const html = await render("2026-11-17T15:00:00Z");
    const faq = [...html.matchAll(/application\/ld\+json">(.*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]))
      .find((data) => data["@type"] === "FAQPage");
    expect(faq).toBeDefined();
    const asked = faq.mainEntity[0];
    expect(asked.name).toBe("Is there a daily geopolitical briefing by email?");
    expect(asked.acceptedAnswer.text).toMatch(/^Yes\. /);
    expect(asked.acceptedAnswer.text).toContain("Situation Daily");
    const costs = faq.mainEntity.find(
      (entry: { name: string }) => entry.name === "What does it cost?",
    );
    expect(costs.acceptedAnswer.text).toContain("$5 a month");
    for (const entry of faq.mainEntity) {
      expect(text(html).toLowerCase()).toContain(entry.name.toLowerCase());
      expect(text(html).toLowerCase()).toContain(
        entry.acceptedAnswer.text.toLowerCase(),
      );
    }
  });

  it("shows the issue's situation headings when the issue held an event", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-17T10:30:00Z");
    const html = await render("2026-11-17T15:00:00Z");
    expect(text(html)).toContain("Iran launches missiles at Haifa");
    expect(issueHeadings(html)).toBeGreaterThan(0);
    expect(text(html)).not.toContain(
      "No line on the wire made a sound in the 24 hours this issue covers, so it held no event.",
    );
  });

  it("shows its empty sentence, and no situation heading, when the issue held no event", async () => {
    const html = await render("2026-11-17T15:00:00Z");
    expect(text(html)).toContain(
      "No line on the wire made a sound in the 24 hours this issue covers, so it held no event.",
    );
    expect(issueHeadings(html)).toBe(0);
  });

  it("lists every issue it has sent, newest first, each to its own page", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-24T10:30:00Z");
    await line("Iran launches missiles at Eilat", "2026-11-23T10:30:00Z");
    await stored("2026-11-23");
    await stored("2026-11-24");

    const html = await render("2026-11-25T15:00:00Z");

    expect(text(html)).toContain("Every issue");
    expect(
      [...html.matchAll(/href="\/situation-daily\/(\d{4}-\d{2}-\d{2})"/g)].map(
        (match) => match[1],
      ),
    ).toEqual(["2026-11-24", "2026-11-23"]);
    expect(text(html)).toContain("24 November 2026");
    expect(html).toContain('dateTime="2026-11-24"');
  });

  it("leaves the archive and the latest issue's own link out until a briefing is filed", async () => {
    await line("Iran launches missiles at Haifa", "2026-11-17T10:30:00Z");

    const before = await render("2026-11-17T15:00:00Z");
    expect(text(before)).not.toContain("Every issue");
    expect(before).not.toContain('href="/situation-daily/2026-11-17"');

    await stored("2026-11-17");
    const after = await render("2026-11-17T15:00:00Z");
    expect(after).toContain('href="/situation-daily/2026-11-17"');
  });

  it("builds the issue without reading the config once per line", async () => {
    for (let one = 0; one < 12; one += 1) {
      await line(
        `Iran launches missiles at place ${one}`,
        "2026-11-17T10:30:00Z",
      );
    }
    configReads.length = 0;

    await render("2026-11-17T15:00:00Z");

    const read = configReads.filter((path) => path === situationsConfigPath);
    expect(read.length).toBeLessThanOrEqual(1);
  });
});
