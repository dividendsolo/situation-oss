import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines, youtubeLive } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { MAP_QUERY_KEYS } from "@/guest-cache/routes";
import { testDatabase } from "@/test/database";
import { loadMapPage, type Search } from "./load";
import type { MapViewProps } from "./map-view";

const reads = vi.hoisted(() => ({ map: 0 }));

vi.mock("@/map/data", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/map/data")>();
  return {
    ...real,
    readMaps: async (...args: Parameters<typeof real.readMaps>) => {
      reads.map += 1;
      return real.readMaps(...args);
    },
  };
});

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ has: () => false }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  readVisitor: async () => ({ visitor, renewed: [] }),
}));

const DAY = "2026-10-12";

const TEHRAN_TITLE = "Explosions in Tehran";
const BANDAR_TITLE = "Explosions in Bandar Abbas, Iran";
const GENEVA_TITLE = "Talks continue in Geneva on the Iran nuclear file";
const NATANZ_TITLE = "Iran reports explosions near Natanz";

let db: Awaited<ReturnType<typeof testDatabase>>;
let visitor: Visitor;

const person = {
  id: "person-live",
  email: "live@example.com",
  access: "lifetime" as const,
  freeWeekEndsAt: null,
  subscriptionEndsAt: null,
  confirmedAt: new Date(`${DAY}T09:00:00Z`),
  dailySubscribed: true,
  unsubscribeToken: "token",
  hasPassword: true,
};

const over = {
  ...person,
  access: "free_week" as const,
  freeWeekEndsAt: new Date("2026-10-01T00:00:00Z"),
  subscriptionEndsAt: null,
};

const at = new Date(`${DAY}T09:00:00Z`);

const guest: Visitor = {
  person: null,
  access: accessFor(null, at),
  tester: false,
  viewAs: null,
};

const live: Visitor = {
  person,
  access: accessFor(person, at),
  tester: false,
  viewAs: null,
};

const weekOver: Visitor = {
  person: over,
  access: accessFor(over, at),
  tester: false,
  viewAs: null,
};

const line = (title: string, time: string, url: string) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: new Date(`${DAY}T${time}Z`),
  fetchedAt: new Date(`${DAY}T${time}Z`),
});

const oneMap = async (query: Search = {}) => {
  const props = await loadMapPage(null, query, false);
  if (props === null) throw new Error("/map has no page");
  return props;
};

const embed = async (key: string, query: Search = {}) => {
  const props = await loadMapPage(key, query, true);
  if (props === null) throw new Error(`/map/${key}/embed has no page`);
  return props;
};

const titles = (props: MapViewProps) =>
  [...props.readings.lines.values()].map((line) => line.title);

const clock = async (time: string, run: () => Promise<void>) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(time));
  try {
    await run();
  } finally {
    vi.useRealTimers();
  }
};

beforeAll(async () => {
  db = await testDatabase();
  await db
    .insert(headlines)
    .values([line(TEHRAN_TITLE, "12:00:00", "hormuz-tehran")]);
});

beforeEach(forgetGuestCopies);

describe("the guest copy of the one map", () => {
  it("holds one copy for the minute, and serves it while the next minute builds its own", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T14:05:10Z`, async () => {
      const first = await oneMap();
      expect(titles(first)).toContain(TEHRAN_TITLE);
      expect(titles(first)).not.toContain(BANDAR_TITLE);
      await db
        .insert(headlines)
        .values([line(BANDAR_TITLE, "12:40:00", "hormuz-bandar")]);
      vi.setSystemTime(new Date(`${DAY}T14:05:59Z`));
      const sameMinute = await oneMap();
      expect(titles(sameMinute)).toContain(TEHRAN_TITLE);
      expect(titles(sameMinute)).not.toContain(BANDAR_TITLE);
      expect(reads.map).toBe(1);
      vi.setSystemTime(new Date(`${DAY}T14:06:10Z`));
      const nextMinute = await oneMap();
      expect(titles(nextMinute)).not.toContain(BANDAR_TITLE);
      expect(reads.map).toBe(2);
      await vi.waitFor(async () => {
        expect(titles(await oneMap())).toContain(BANDAR_TITLE);
      });
      expect(reads.map).toBe(2);
    });
  });

  it("is never served to a live visitor, nor to a signed-in one whose week is over", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T15:05:10Z`, async () => {
      await oneMap();
      await db
        .insert(headlines)
        .values([line(GENEVA_TITLE, "12:50:00", "hormuz-geneva")]);
      visitor = live;
      expect(titles(await oneMap())).toContain(GENEVA_TITLE);
      visitor = weekOver;
      expect(titles(await oneMap())).toContain(GENEVA_TITLE);
      expect(reads.map).toBe(3);
      visitor = guest;
      expect(titles(await oneMap())).not.toContain(GENEVA_TITLE);
      expect(reads.map).toBe(3);
    });
  });

  it("is never served to a request with a query the page reads", async () => {
    visitor = guest;
    reads.map = 0;
    const source = readFileSync(join(import.meta.dirname, "load.ts"), "utf8");
    const readKeys = [
      ...new Set(
        [...source.matchAll(/search\.([A-Za-z_]+)/g)].map((match) => match[1]),
      ),
    ];
    expect(readKeys.length).toBeGreaterThan(0);
    expect([...readKeys].sort()).toEqual([...MAP_QUERY_KEYS].sort());
    await clock(`${DAY}T16:05:10Z`, async () => {
      await oneMap();
      await db
        .insert(headlines)
        .values([line(NATANZ_TITLE, "12:55:00", "hormuz-natanz")]);
      for (const key of readKeys) {
        expect(titles(await oneMap({ [key]: "2" }))).toContain(NATANZ_TITLE);
      }
      expect(titles(await oneMap())).not.toContain(NATANZ_TITLE);
      expect(reads.map).toBe(1 + readKeys.length);
    });
  });

  it("keeps one copy per page, so an embed builds its own", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T17:05:10Z`, async () => {
      const whole = await oneMap();
      const hormuz = await embed("hormuz");
      expect(hormuz.embed).toBe(true);
      expect(hormuz.path).toBe("/map/hormuz/embed");
      expect(hormuz.readings).not.toBe(whole.readings);
      expect(
        hormuz.readings.entries.map((entry) => entry.situation.key),
      ).toEqual(["hormuz"]);
      expect((await embed("ukraine")).path).toBe("/map/ukraine/embed");
      expect(reads.map).toBe(3);
    });
  });

  it("answers nothing for a key with no map, and reads nothing for it", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T18:05:10Z`, async () => {
      expect(await loadMapPage("nowhere", {}, true)).toBeNull();
      expect(await loadMapPage("us_debt", {}, true)).toBeNull();
      expect(await loadMapPage("nowhere", {}, false)).toBeNull();
      expect(reads.map).toBe(0);
    });
  });
});

const AL_JAZEERA = "UCNye-wNBqNL5ZzHSJj3l8Bg";
const TRT = "UC7fWeaHhqgM4Ry-RMpM2YYw";
const MARIO = "UCTWBp-39z6tvz4-LQB-Z_QA";

describe("the map's corner stream", () => {
  it("offers every situation's stream to a guest, and plays the one the visit names", async () => {
    visitor = guest;
    await clock(`${DAY}T19:05:10Z`, async () => {
      await db.insert(youtubeLive).values([
        {
          channelId: AL_JAZEERA,
          state: "live",
          videoId: "aj9",
          title: "Al Jazeera English",
          startsAt: null,
          checkedAt: at,
        },
        {
          channelId: TRT,
          state: "offline",
          videoId: null,
          title: null,
          startsAt: null,
          checkedAt: at,
        },
      ]);
      const button = await oneMap();
      expect(button.corner).toBeNull();
      const keys = button.cornerStreams.map((stream) => stream.key);
      expect(keys).toContain(AL_JAZEERA);
      expect(keys).not.toContain(TRT);
      const carried = await oneMap({ v: AL_JAZEERA });
      expect(carried.corner?.video.video_id).toBe("aj9");
      expect(carried.corner?.situation).toBe("hormuz");
      expect((await oneMap({ v: "nowhere" })).corner).toBeNull();
    });
  });

  it("offers a live streamer to a live reader and never to a guest", async () => {
    await clock(`${DAY}T21:05:10Z`, async () => {
      await db.insert(youtubeLive).values({
        channelId: MARIO,
        state: "live",
        videoId: "mario1",
        title: "Mario Nawfal",
        startsAt: null,
        checkedAt: at,
      });
      visitor = guest;
      const seen = await oneMap({ v: MARIO });
      expect(seen.cornerStreams.map((stream) => stream.key)).not.toContain(
        MARIO,
      );
      expect(seen.corner).toBeNull();
      visitor = live;
      const reader = await oneMap({ v: MARIO });
      expect(reader.cornerStreams.map((stream) => stream.key)).toContain(MARIO);
      expect(reader.corner?.video.video_id).toBe("mario1");
    });
  });

  it("keeps the desk's embed free of the corner", async () => {
    visitor = guest;
    await clock(`${DAY}T20:05:10Z`, async () => {
      const hormuz = await embed("hormuz", { v: AL_JAZEERA });
      expect(hormuz.corner).toBeNull();
      expect(hormuz.cornerStreams).toEqual([]);
    });
  });
});
