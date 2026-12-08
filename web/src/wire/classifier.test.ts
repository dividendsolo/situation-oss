import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { loadMapSituation, loadSituations } from "@/config/situations";
import { collectSections } from "@/daily/digest";
import { headlines, wireLlmUsage } from "@/db/schema";
import { deskColumns } from "@/desk/lines";
import { Board, type BoardLine } from "@/map/board";
import { readMap } from "@/map/data";
import { testDatabase } from "@/test/database";
import {
  CLAIM_STALE_MS,
  classifierSettings,
  classifyPending,
  consumeBudget,
  HOLD_MS,
  held,
  holdGate,
  holdSelected,
  lineEvent,
  llmReading,
  parseAnswer,
  wireLlm,
  withReading,
} from "./classifier";
import fixture from "./classifier.fixture.json";
import { ingestLine } from "./ingest";
import { refreshWire } from "./refresh";

type Db = Awaited<ReturnType<typeof testDatabase>>;
type HeadlineRow = typeof headlines.$inferSelect;

type FixtureRow = {
  title: string;
  source: string;
  note: string;
  expects_llm: boolean;
  llm_json?: string;
  expected: { sounds: string[]; launch_kind: string | null };
};

let db: Db;
const situations = loadSituations();
const now = new Date("2026-10-11T12:00:00Z");
const settings = {
  enabled: true,
  apiKey: "test-key",
  dailyBudget: 2000,
  model: "test-model",
};
const quiet = () => {};
const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

beforeEach(async () => {
  db = await testDatabase();
});

function stubFetcher(responses: (Response | Error)[]) {
  const calls: string[] = [];
  const fetcher = (async (input: string | URL | Request) => {
    calls.push(String(input));
    const next = responses.shift();
    if (next === undefined)
      throw new Error("the wire kept calling past its stubbed responses");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { fetcher, calls };
}

const answer = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
  });

const insert = async (
  over: Partial<typeof headlines.$inferInsert> & { title: string },
) =>
  (
    await db
      .insert(headlines)
      .values({
        url: `u-${over.title.slice(0, 24)}-${Math.random()}`,
        source: "@x",
        postedAt: now,
        fetchedAt: now,
        ...over,
      })
      .returning()
  )[0];

const lineOf = (row: HeadlineRow): BoardLine => ({
  id: row.id,
  title: row.title,
  quoteAuthor: row.quoteAuthor,
  quoteText: row.quoteText,
  source: row.source,
  at: seconds(row.postedAt),
  mediaType: row.mediaType,
  llm: llmReading(row),
});

const boardFor = (row: HeadlineRow) =>
  new Board(
    loadMapSituation("hormuz")?.map ?? { lon: [0, 1], lat: [0, 1] },
    [lineOf(row)],
    seconds(now),
    seconds(now),
  );

const classifyOne = async (title: string, llmJson: string | null) => {
  const { fetcher } = stubFetcher(llmJson === null ? [] : [answer(llmJson)]);
  await ingestLine(
    db,
    { title, url: `u-one-${Math.random()}`, source: "@x", postedAt: now },
    now,
    holdGate(settings, situations),
  );
  await classifyPending({
    db,
    settings,
    situations,
    fetcher,
    now,
    warn: quiet,
  });
  return (await db.select().from(headlines))[0];
};

describe("the spend switch", () => {
  it("names its keys and stays off without the flag or the key", () => {
    expect(classifierSettings({})).toEqual({
      enabled: false,
      apiKey: null,
      dailyBudget: 2000,
      model: "deepseek/deepseek-chat-v3-0324",
    });
    expect(classifierSettings({ WIRE_LLM_ENABLED: "true" }).enabled).toBe(
      false,
    );
    expect(
      classifierSettings({
        WIRE_LLM_ENABLED: "true",
        OPENROUTER_API_KEY: "k",
        WIRE_LLM_DAILY_BUDGET: "12",
        WIRE_LLM_MODEL: "m",
      }),
    ).toEqual({
      enabled: true,
      apiKey: "k",
      dailyBudget: 12,
      model: "m",
    });
  });

  it("with the flag off writes no state and makes no call", async () => {
    const off = { ...settings, enabled: false };
    const { fetcher, calls } = stubFetcher([]);
    const row = await insert({ title: "Iran launches missiles at Jordan" });
    expect(
      await classifyPending({
        db,
        settings: off,
        situations,
        fetcher,
        now,
        warn: quiet,
      }),
    ).toEqual({ skipped: "wire LLM is off" });
    expect(calls).toEqual([]);
    expect((await db.select().from(headlines))[0].llmState).toBe(row.llmState);
    expect(row.llmState).toBeNull();
    expect(lineEvent(withReading(row)).sounds).toEqual(["missile"]);
  });
});

describe("the hold", () => {
  it("holds a sounded line and a keyword line, and lets an off-topic one go", () => {
    const gate = holdGate(settings, situations);
    expect(
      gate({ title: "Iran launches missiles at Jordan", source: "@x" }),
    ).toBe(true);
    expect(gate({ title: "Trump vows to reopen Hormuz", source: "@x" })).toBe(
      true,
    );
    expect(gate({ title: "Liverpool vs Atletico Madrid", source: "@x" })).toBe(
      false,
    );
    expect(
      holdSelected(
        { title: "Iran launches missiles at Jordan", source: "Al Jazeera" },
        situations,
      ),
    ).toBe(true);
  });

  it("never holds a line with media, whose sound is suppressed", () => {
    expect(
      holdSelected(
        { title: "Iran launches missiles at Israel", source: "@x" },
        situations,
      ),
    ).toBe(true);
    expect(
      holdGate(
        settings,
        situations,
      )({
        title: "Iran launches missiles at Israel",
        source: "@x",
        mediaType: "video",
      }),
    ).toBe(false);
  });

  it("lets a new gated line in as pending, and off the desk until the hold", async () => {
    const gate = holdGate(settings, situations);
    expect(
      await ingestLine(
        db,
        {
          title: "Iran launches missiles at Israel",
          url: "u-held",
          source: "@qa",
          postedAt: now,
        },
        now,
        gate,
      ),
    ).toBe("new");
    const [row] = await db.select().from(headlines);
    expect(row.llmState).toBe("pending");
    expect(held(row, now)).toBe(true);
    expect(held(row, new Date(now.getTime() + HOLD_MS + 1))).toBe(false);

    const atOnce = await deskColumns(db, situations, { live: true }, now);
    expect(
      [...atOnce.values()]
        .flatMap((column) => column.visible)
        .map((l) => l.url),
    ).not.toContain("u-held");

    const later = new Date(now.getTime() + HOLD_MS + 1);
    const shown = await deskColumns(db, situations, { live: true }, later);
    const line = [...shown.values()]
      .flatMap((column) => [...column.visible, ...column.locked])
      .find((l) => l.url === "u-held");
    expect(line?.sounds).toEqual(["missile"]);
  });

  it("classifies as the ingest finishes, so the answer beats the hold", async () => {
    const { fetcher, calls } = stubFetcher([
      answer('{"sounds": [], "launch_kind": "none", "reason": "a report"}'),
    ]);
    const llm = wireLlm({
      db,
      env: { WIRE_LLM_ENABLED: "true", OPENROUTER_API_KEY: "k" },
      situations,
      fetcher,
      now: () => now,
      warn: quiet,
    });
    expect(
      await refreshWire(
        db,
        [{ name: "Feed", url: "feed" }],
        async () => [
          {
            title: "Iran launches missiles at Jordan",
            url: "u-ingested",
            source: "Feed",
            postedAt: now,
          },
        ],
        now,
        quiet,
        llm.hold,
        llm.classify,
      ),
    ).toEqual({ newLines: 1, failed: [] });

    const [row] = await db
      .select()
      .from(headlines)
      .where(eq(headlines.url, "u-ingested"));
    expect(row.llmState).toBe("done");
    expect(calls.length).toBe(1);
    expect(held(row, now)).toBe(false);

    const later = new Date(now.getTime() + HOLD_MS + 1);
    const shown = await deskColumns(db, situations, { live: true }, later);
    const line = [...shown.values()]
      .flatMap((column) => [...column.visible, ...column.locked])
      .find((entry: { url: string }) => entry.url === "u-ingested");
    expect(line?.sounds).toEqual([]);
  });

  it("holds a pending line off the map and the digest, and shows it once it is final", async () => {
    const row = await insert({
      title: "Iran launches missiles at Israel",
      source: "@qa",
      llmState: "pending",
    });
    const situation = loadMapSituation("hormuz");
    if (!situation) throw new Error("no hormuz map");
    const noStory = async () => false;

    const heldMap = await readMap(
      db,
      situations,
      situation,
      { live: true },
      now,
      null,
    );
    expect([...heldMap.lines.values()]).toEqual([]);
    expect(heldMap.board.flights).toEqual([]);
    expect(
      (await collectSections(db, situations, now, noStory)).flatMap(
        (section) => section.entries,
      ),
    ).toEqual([]);

    await db
      .update(headlines)
      .set({ llmState: null })
      .where(eq(headlines.id, row.id));
    const shownMap = await readMap(
      db,
      situations,
      situation,
      { live: true },
      now,
      null,
    );
    expect([...shownMap.lines.values()].map((line) => line.id)).toContain(
      row.id,
    );
    expect(
      (await collectSections(db, situations, now, noStory)).flatMap((section) =>
        section.entries.map((entry) => entry.id),
      ),
    ).toContain(row.id);
  });

  it("treats a claimed row as held, the same as a pending one", async () => {
    const row = await insert({
      url: "u-claimed",
      title: "Iran launches missiles at Israel",
      llmState: "classifying",
      llmClaimedAt: now,
    });
    expect(held(row, now)).toBe(true);
    expect(held(row, new Date(now.getTime() + HOLD_MS + 1))).toBe(false);
  });

  it("an ungated line is final at the regex", async () => {
    const gate = holdGate(settings, situations);
    await ingestLine(
      db,
      {
        title: "Liverpool vs Atletico Madrid",
        url: "u-off-topic",
        source: "@x",
        postedAt: now,
      },
      now,
      gate,
    );
    const [row] = await db.select().from(headlines);
    expect(row.llmState).toBeNull();
  });
});

describe("the second opinion", () => {
  it("vetoes a sounded line, and the map draws no arc", async () => {
    const row = await classifyOne(
      "Iran launches missiles at Jordan",
      '{"sounds": [], "launch_kind": "none", "reason": "a report"}',
    );
    expect(row.llmState).toBe("done");
    expect(row.llmReason).toBe("a report");
    expect(lineEvent(withReading(row)).sounds).toEqual([]);
    expect(lineEvent(withReading(row)).launchKind).toBeNull();
    expect(boardFor(row).flights).toEqual([]);
  });

  it("rescues a regex-silent keyword line, and the map draws its arc", async () => {
    const row = await classifyOne(
      "REPORTS SAY IRAN HAS LAUNCHED 40 MISSILES AT ISRAEL",
      '{"sounds": ["missile"], "launch_kind": "missile", "reason": "a live launch"}',
    );
    expect(row.llmState).toBe("done");
    expect(lineEvent(withReading(row)).sounds).toEqual(["missile"]);
    expect(lineEvent(withReading(row)).launchKind).toBe("missile");
    const flights = boardFor(row).flights;
    expect(flights.length).toBe(1);
    expect(flights[0].place?.name).toBe("Israel");
  });

  it("keeps a media line suppressed whatever the model says", async () => {
    const row = await classifyOne(
      "Iran launches missiles at Jordan",
      '{"sounds": ["missile"], "launch_kind": "missile", "reason": "loud"}',
    );
    const withMedia = { ...row, mediaType: "video" };
    expect(lineEvent(withMedia).suppressed).toBe(true);
    expect(lineEvent(withMedia).sounds).toEqual([]);
  });

  it("a timeout, an error response, garbage, an unknown theme and an unknown kind all leave the regex answer in place", async () => {
    const cases: [string, Response | Error][] = [
      ["timeout", new Error("ReadTimeout")],
      [
        "error response",
        new Response("nope", { status: 500, statusText: "Error" }),
      ],
      ["garbage", answer("not json at all")],
      [
        "unknown theme",
        answer('{"sounds": ["nuke"], "launch_kind": "missile"}'),
      ],
      [
        "unknown kind",
        answer('{"sounds": ["missile"], "launch_kind": "swarm"}'),
      ],
    ];
    for (const [name, response] of cases) {
      const { fetcher, calls } = stubFetcher([response]);
      await ingestLine(
        db,
        {
          title: `Iran launches missiles at Jordan ${name}`,
          url: `u-${name}`,
          source: "@x",
          postedAt: now,
        },
        now,
        holdGate(settings, situations),
      );
      const summary = await classifyPending({
        db,
        settings,
        situations,
        fetcher,
        now,
        warn: quiet,
      });
      expect(summary).toEqual({ classified: 0, failed: 1, skipped: 0 });
      expect(calls.length).toBe(1);
      const [row] = await db
        .select()
        .from(headlines)
        .where(eq(headlines.url, `u-${name}`));
      expect(row.llmState).toBe("failed");
      expect(lineEvent(withReading(row)).sounds).toEqual(["missile"]);
      await db.delete(headlines).where(eq(headlines.url, `u-${name}`));
    }
  });
});

describe("the daily budget", () => {
  it("stops stage 2 at the limit and resumes the next day", async () => {
    const one = { ...settings, dailyBudget: 1 };
    await insert({
      title: "Iran launches missiles at Jordan",
      url: "u-budget-1",
      llmState: "pending",
    });
    await insert({
      title: "Iran launches missiles at Israel",
      url: "u-budget-2",
      llmState: "pending",
    });
    const { fetcher } = stubFetcher([
      answer('{"sounds": [], "launch_kind": "none", "reason": "vetoed"}'),
    ]);
    expect(
      await classifyPending({
        db,
        settings: one,
        situations,
        fetcher,
        now,
        warn: quiet,
      }),
    ).toEqual({ classified: 1, failed: 0, skipped: 1 });
    const first = (
      await db.select().from(headlines).where(eq(headlines.url, "u-budget-1"))
    )[0];
    const second = (
      await db.select().from(headlines).where(eq(headlines.url, "u-budget-2"))
    )[0];
    expect(first.llmState).toBe("done");
    expect(second.llmState).toBe("skipped");
    expect(lineEvent(withReading(second)).sounds).toEqual(["missile"]);

    await db
      .update(headlines)
      .set({ llmState: "pending" })
      .where(eq(headlines.url, "u-budget-2"));
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const { fetcher: nextDay } = stubFetcher([
      answer(
        '{"sounds": ["missile"], "launch_kind": "missile", "reason": "rescue"}',
      ),
    ]);
    expect(
      await classifyPending({
        db,
        settings: one,
        situations,
        fetcher: nextDay,
        now: tomorrow,
        warn: quiet,
      }),
    ).toEqual({ classified: 1, failed: 0, skipped: 0 });
  });

  it("counts a day's calls in one atomic upsert (#398)", async () => {
    await Promise.all(Array.from({ length: 5 }, () => consumeBudget(db, now)));
    const [usage] = await db.select().from(wireLlmUsage);
    expect(usage).toMatchObject({ calls: 5 });
    await consumeBudget(db, new Date(now.getTime() + 24 * 60 * 60 * 1000));
    const all = await db.select().from(wireLlmUsage);
    expect(all.length).toBe(2);
  });
});

describe("the claim", () => {
  const slowFetcher = (calls: string[], wait: number) =>
    (async (input: string | URL | Request) => {
      calls.push(String(input));
      await new Promise((resolve) => setTimeout(resolve, wait));
      return answer(
        '{"sounds": [], "launch_kind": "none", "reason": "vetoed"}',
      );
    }) as typeof fetch;

  it("pays once for a line when two runs classify at the same time", async () => {
    for (const n of [1, 2, 3]) {
      await insert({
        title: `Iran launches missiles at Jordan ${n}`,
        url: `u-race-${n}`,
        llmState: "pending",
      });
    }
    const calls: string[] = [];
    const fetcher = slowFetcher(calls, 50);
    const run = () =>
      classifyPending({ db, settings, situations, fetcher, now, warn: quiet });

    const runs = await Promise.all([run(), run()]);

    expect(calls.length).toBe(3);
    const rows = await db.select().from(headlines);
    expect(rows.map((row) => row.llmState)).toEqual(["done", "done", "done"]);
    const classified = runs.reduce(
      (total, summary) =>
        total + ("classified" in summary ? summary.classified : 0),
      0,
    );
    expect(classified).toBe(3);
    const [usage] = await db.select().from(wireLlmUsage);
    expect(usage.calls).toBe(3);
  });

  it("reclaims a line a crashed run left claimed, and leaves a fresh claim alone", async () => {
    await insert({
      title: "Iran launches missiles at Jordan",
      url: "u-stale",
      llmState: "classifying",
      llmClaimedAt: new Date(now.getTime() - CLAIM_STALE_MS - 1),
    });
    await insert({
      title: "Iran launches missiles at Israel",
      url: "u-fresh",
      llmState: "classifying",
      llmClaimedAt: now,
    });
    const { fetcher, calls } = stubFetcher([
      answer(
        '{"sounds": ["missile"], "launch_kind": "missile", "reason": "rescue"}',
      ),
    ]);

    expect(
      await classifyPending({
        db,
        settings,
        situations,
        fetcher,
        now,
        warn: quiet,
      }),
    ).toEqual({ classified: 1, failed: 0, skipped: 0 });
    expect(calls.length).toBe(1);
    const stored = await db.select().from(headlines);
    expect(stored.find((row) => row.url === "u-stale")?.llmState).toBe("done");
    expect(stored.find((row) => row.url === "u-fresh")?.llmState).toBe(
      "classifying",
    );
  });
});

describe("the answer", () => {
  it("reads only the sound names and launch kinds the ear knows", () => {
    expect(parseAnswer("")).toBeNull();
    expect(parseAnswer("[]")).toBeNull();
    expect(parseAnswer('{"sounds": ["missile", "missile"]}')).toEqual({
      sounds: ["missile"],
      launchKind: null,
      reason: "",
    });
    expect(parseAnswer('{"sounds": ["missile"], "launch_kind": ""}')).toEqual({
      sounds: ["missile"],
      launchKind: null,
      reason: "",
    });
  });

  it("keeps the balloon the ear now hears, and still refuses a kind it does not (#652)", () => {
    expect(
      parseAnswer(
        '{"sounds": ["balloon"], "launch_kind": "balloon", "reason": "a live balloon launch"}',
      ),
    ).toEqual({
      sounds: ["balloon"],
      launchKind: "balloon",
      reason: "a live balloon launch",
    });
    expect(
      parseAnswer('{"sounds": ["balloon"], "launch_kind": "kite"}'),
    ).toBeNull();
  });
});

describe("the classifier regression fixture", () => {
  it("lands every row on its expected decision, and calls the model only for the gated rows", async () => {
    const rows = fixture as FixtureRow[];
    const gated = rows.filter((row) => row.expects_llm);
    const { fetcher, calls } = stubFetcher(
      gated.map((row) => answer(row.llm_json ?? "")),
    );
    const gate = holdGate(settings, situations);
    for (const [index, row] of rows.entries()) {
      await ingestLine(
        db,
        {
          title: row.title,
          url: `u-fixture-${index}`,
          source: row.source,
          postedAt: now,
        },
        now,
        gate,
      );
    }
    expect(
      await classifyPending({
        db,
        settings,
        situations,
        fetcher,
        now,
        warn: quiet,
      }),
    ).toEqual({ classified: gated.length, failed: 0, skipped: 0 });
    expect(calls.length).toBe(gated.length);

    const stored = await db.select().from(headlines);
    for (const [index, row] of rows.entries()) {
      const line = stored.find((entry) => entry.url === `u-fixture-${index}`);
      if (!line) throw new Error(`missing fixture row ${index}`);
      expect(line.llmState).toBe(row.expects_llm ? "done" : null);
      const event = lineEvent(withReading(line));
      expect([...event.sounds].sort()).toEqual([...row.expected.sounds].sort());
      expect(event.launchKind).toBe(row.expected.launch_kind);
    }
  });
});
