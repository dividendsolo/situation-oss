import { beforeAll, describe, expect, it } from "vitest";
import { loadRosterSettings, loadSituations } from "@/config/situations";
import { headlines } from "@/db/schema";
import { testDatabase } from "@/test/database";
import type { Member } from "./members";
import { rosterMembers } from "./members";
import {
  buildReport,
  type MemberReport,
  type RosterReport,
  renderJson,
  renderMarkdown,
} from "./report";
import { type MemberWindow, reasonsFor } from "./score";

let db: Awaited<ReturnType<typeof testDatabase>>;

const now = new Date("2026-10-15T12:00:00Z");

const DAY = 24 * 60 * 60 * 1000;

const at = (days: number, minutesLater = 0) =>
  new Date(now.getTime() - days * DAY + minutesLater * 60 * 1000);

let urls = 0;

const insert = async (
  source: string,
  title: string,
  postedAt: Date,
  quote: { author: string; text: string } | null = null,
) => {
  urls += 1;
  await db.insert(headlines).values({
    url: `https://example.com/${source}/${urls}`,
    title,
    source,
    postedAt,
    fetchedAt: postedAt,
    quoteAuthor: quote?.author ?? null,
    quoteText: quote?.text ?? null,
  });
};

const members: Member[] = [
  {
    id: "feed:Al Jazeera",
    kind: "feed",
    label: "Al Jazeera",
    source: "Al Jazeera",
    situations: [],
  },
  {
    id: "x:loud",
    kind: "x_global",
    label: "@loud",
    source: "@loud",
    situations: [],
  },
  {
    id: "x:quiet",
    kind: "x_global",
    label: "@quiet",
    source: "@quiet",
    situations: [],
  },
  {
    id: "x:silent",
    kind: "x_global",
    label: "@silent",
    source: "@silent",
    situations: [],
  },
  {
    id: "x:presstv",
    kind: "x_pinned",
    label: "@PressTV",
    source: "@PressTV",
    situations: ["hormuz"],
  },
];

const LOUD = [
  ["Explosions heard in Kyiv", 1],
  ["Explosions heard in Kharkiv", 2],
  ["Explosions heard in Odesa", 3],
] as const;

const QUIET = [
  ["Explosions heard in Donetsk", 12],
  ["Explosions heard in Luhansk", 11],
  ["Explosions heard in Sumy", 10],
] as const;

const ON_ROSTER = [
  ["Al Jazeera", "An older line from the feed"],
  ["@loud", "An older post"],
  ["@PressTV", "An older post"],
] as const;

const ALONE = [
  ["Explosions heard in Dnipro", 5],
  ["Explosions heard in Zaporizhzhia", 6],
  ["Explosions heard in Kherson", 7],
  ["Explosions heard in Kursk", 8],
  ["Explosions heard in Belgorod", 9],
  ["Explosions heard in Bryansk", 10],
] as const;

beforeAll(async () => {
  db = await testDatabase();
  for (const [title, day] of LOUD) {
    await insert("Al Jazeera", title, at(day));
    await insert("@loud", title, at(day, 10));
  }
  for (const [title, day] of QUIET) {
    await insert("Al Jazeera", title, at(day));
    await insert("@quiet", title, at(day, 10));
  }
  for (const [title, day] of ALONE) {
    await insert("Al Jazeera", title, at(day));
  }
  for (const [source, title] of ON_ROSTER) {
    await insert(source, title, at(100));
  }
  for (const [index, place] of ["Tehran", "Isfahan", "Natanz"].entries()) {
    await insert(
      "@PressTV",
      `Iran says its air defenses engaged targets over ${place}`,
      at(index + 2),
    );
  }
  for (const day of [6, 7, 8, 9]) {
    await insert("@loud", "This.", at(day, 120), {
      author: "someoneelse",
      text: "The Strait of Hormuz remains closed to all tanker traffic tonight",
    });
  }
});

const report = () =>
  buildReport({
    db,
    now,
    members,
    situations: loadSituations(),
    sameStory: async () => null,
    addsInformation: async () => null,
  });

const window = (over: Partial<MemberWindow>): MemberWindow => ({
  days: 30,
  since: now,
  daysOnRoster: 26,
  linesRead: 0,
  wired: 0,
  linesPerDay: 0,
  wireShare: [],
  costUsd: null,
  stories: 0,
  firstToBreak: 0,
  firstToBreakPerWeek: 0,
  exclusives: 0,
  exclusivesPerWeek: 0,
  quotes: 0,
  echoes: 0,
  echoShare: null,
  ...over,
});

const feed: Member = {
  id: "feed:Al Jazeera",
  kind: "feed",
  label: "Al Jazeera",
  source: "Al Jazeera",
  situations: [],
};

const exemptReport = (over: Partial<MemberReport>): RosterReport => ({
  generatedAt: now.toISOString(),
  settings: loadRosterSettings(),
  flagged: [],
  members: [
    {
      id: "feed:Axios",
      label: "Axios",
      kind: "feed",
      situations: [],
      firstSeenAt: at(0.15).toISOString(),
      daysOnRoster: 0.15,
      recommendation: "new",
      soleVoiceOf: ["us_debt"],
      reasons: [],
      windows: [window({})],
      judge: window({}),
      samples: { wire: [], echoes: [] },
      ...over,
    },
  ],
});

describe("the bars", () => {
  it("flags a feed under one exclusive a week with its rate", () => {
    expect(
      reasonsFor(
        feed,
        window({
          exclusives: 3,
          exclusivesPerWeek: 0.81,
          linesRead: 6,
          daysOnRoster: 26,
        }),
        loadRosterSettings(),
      ),
    ).toEqual([
      "0.81 exclusives/week, bar 1/week (3 exclusives in 30 days, 6 lines, 26 days on the roster)",
    ]);
  });

  it("keeps a feed at the bar", () => {
    expect(
      reasonsFor(
        feed,
        window({ exclusives: 4, exclusivesPerWeek: 1 }),
        loadRosterSettings(),
      ),
    ).toEqual([]);
  });
});

describe("the roster report", () => {
  it("prints every member with 30, 60 and 90 day measures", async () => {
    const built = await report();
    expect(built.members.map((member) => member.id)).toEqual(
      members.map((member) => member.id),
    );
    for (const member of built.members) {
      expect(member.windows.map((window) => window.days)).toEqual([30, 60, 90]);
    }
    const feed = built.members[0];
    expect(feed.judge).toMatchObject({
      linesRead: 12,
      wired: 12,
      firstToBreak: 12,
      exclusives: 6,
      costUsd: null,
    });
    expect(feed.judge.wireShare).toEqual([
      { situation: "ukraine", lines: 12, total: 18, share: 0.67 },
      { situation: "hormuz", lines: 0, total: 3, share: 0 },
    ]);
  });

  it("flags a member that broke nothing and echoes instead", async () => {
    const built = await report();
    expect(built.flagged).toEqual(["x:loud"]);
    const loud = built.members[1];
    expect(loud.recommendation).toBe("cut");
    expect(loud.judge).toMatchObject({
      linesRead: 7,
      firstToBreak: 0,
      firstToBreakPerWeek: 0,
      quotes: 4,
      echoes: 4,
      costUsd: 0.035,
    });
    expect(loud.judge.echoShare).toBe(1);
    expect(loud.reasons).toHaveLength(2);
    expect(loud.samples.echoes).toHaveLength(4);
  });

  it("keeps a member that breaks stories every week", async () => {
    const built = await report();
    const feed = built.members[0];
    expect(feed.recommendation).toBe("keep");
    expect(feed.reasons).toEqual([]);
    expect(feed.judge.exclusivesPerWeek).toBeGreaterThanOrEqual(1);
  });

  it("never flags a member inside the grace period", async () => {
    const built = await report();
    const quiet = built.members[2];
    expect(quiet.daysOnRoster).toBeGreaterThan(11.9);
    expect(quiet.daysOnRoster).toBeLessThan(14);
    expect(quiet.judge.firstToBreakPerWeek).toBeLessThan(1);
    expect(quiet.reasons).toEqual([]);
    expect(quiet.recommendation).toBe("new");
  });

  it("never flags the only voice in a column", async () => {
    const built = await report();
    const pinned = built.members[4];
    expect(pinned.judge.exclusivesPerWeek).toBeLessThan(1);
    expect(pinned.soleVoiceOf).toEqual(["hormuz"]);
    expect(pinned.reasons).toEqual([]);
    expect(pinned.recommendation).toBe("sole voice");
  });

  it("reports a member with no lines without judging it", async () => {
    const built = await report();
    const silent = built.members[3];
    expect(silent.daysOnRoster).toBeNull();
    expect(silent.recommendation).toBe("quiet");
    expect(silent.judge.linesRead).toBe(0);
  });

  it("adds no member and drops no member", async () => {
    const built = await report();
    expect(built.members).toHaveLength(members.length);
    expect(new Set(built.members.map((member) => member.id))).toEqual(
      new Set(members.map((member) => member.id)),
    );
  });

  it("gives every member a table row per window, with its wire share", async () => {
    const result = await report();
    const markdown = renderMarkdown(result);
    const rows = markdown.split("\n").filter((line) => line.startsWith("| "));
    for (const member of result.members) {
      for (const window of member.windows) {
        const row = rows.filter(
          (line) =>
            line.startsWith(`| ${member.label} |`) &&
            line.includes(`| ${window.days}d |`),
        );
        expect(row).toHaveLength(1);
      }
    }
    const feed = rows.find(
      (line) => line.startsWith("| Al Jazeera |") && line.includes("| 30d |"),
    );
    expect(feed).toContain("ukraine 67% (12/18)");
    const loud = rows.find(
      (line) => line.startsWith("| @loud |") && line.includes("| 30d |"),
    );
    expect(loud).toContain("$0.04");
  });

  it("renders markdown with the flagged member's numbers and samples", async () => {
    const markdown = renderMarkdown(await report());
    expect(markdown).toContain("| member | kind |");
    expect(markdown).toContain("## @loud — cut");
    expect(markdown).toContain("echo share 100% of 4 quotes (bar 50%)");
    expect(markdown).toContain("Recommendation: cut @loud");
    expect(markdown).toContain("Not judged");
    expect(markdown).toContain("only voice in hormuz");
    const json = JSON.parse(renderJson(await report()));
    expect(json.flagged).toEqual(["x:loud"]);
    expect(json.members[0].judge.days).toBe(30);
  });

  it("says why a new member is not judged and that it is a column's only voice", () => {
    const markdown = renderMarkdown(
      exemptReport({ recommendation: "new", daysOnRoster: 0.15 }),
    );
    expect(markdown).toContain(
      "- Axios: new (0.15 days on the roster, under the 14-day grace period; only voice in us_debt)",
    );
  });

  it("prints the only-voice reason alone for a member past the grace period", () => {
    const markdown = renderMarkdown(
      exemptReport({ recommendation: "sole voice", daysOnRoster: 40 }),
    );
    expect(markdown).toContain("- Axios: sole voice (only voice in us_debt)");
  });
});

describe("the roster config", () => {
  it("keeps the bars in config", () => {
    const settings = loadRosterSettings();
    expect(settings).toEqual({
      graceDays: 14,
      judgeDays: 30,
      windows: [30, 60, 90],
      storyWindowMinutes: 30,
      sameAreaKm: 50,
      echoMaxWords: 3,
      xBars: { firstToBreakPerWeek: 1, echoShareMax: 0.5 },
      feedBars: { exclusivesPerWeek: 1 },
      pinnedBars: { exclusivesPerWeek: 1 },
    });
  });

  it("takes every member from config, and only from config", () => {
    const roster = rosterMembers();
    const feeds = roster.filter((member) => member.kind === "feed");
    expect(feeds.map((member) => member.label)).toEqual([
      "Al Jazeera",
      "BBC World",
      "gCaptain",
      "Axios",
      "Meduza",
      "The Moscow Times",
      "CISA Advisories",
      "BleepingComputer",
      "The Record",
      "The Hacker News",
      "Krebs on Security",
      "Rekt News",
      "OpenAI News",
      "Anthropic Newsroom",
      "Google DeepMind",
      "OpenAI Status",
      "Claude Status",
      "GitHub Status",
    ]);
    const pinned = roster.filter((member) => member.kind === "x_pinned");
    expect(pinned.map((member) => member.label)).toEqual([
      "@PressTV",
      "@PTVBreaking1",
      "@DailyIranNews",
      "@LukeGromen",
      "@ryanhallyall",
      "@NWS",
      "@NHC_Atlantic",
      "@vxunderground",
      "@zachxbt",
      "@PeckShieldAlert",
      "@OpenAI",
      "@AnthropicAI",
      "@GoogleDeepMind",
      "@deepseek_ai",
    ]);
    expect(pinned[0].situations).toEqual(["hormuz"]);
    const global = roster.filter((member) => member.kind === "x_global");
    expect(global.map((member) => member.label)).toContain("@Worldsource24");
    expect(global.map((member) => member.label)).toContain("@ItsTheEnforcer");
    expect(global.map((member) => member.label)).toContain("@officialrnintel");
    expect(global.map((member) => member.label)).not.toContain("@nostre_damus");
    expect(global.map((member) => member.label)).not.toContain("@PressTV");
    expect(new Set(roster.map((member) => member.id)).size).toBe(roster.length);
  });
});
