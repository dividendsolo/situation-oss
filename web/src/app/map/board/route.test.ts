import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { BOARD_QUERY_KEYS } from "@/guest-cache/routes";
import { testDatabase } from "@/test/database";
import { GET } from "./route";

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
const NATANZ_TITLE = "Iran reports explosions near Natanz";
const KYIV_TITLE = "Air defense over Ukraine through the night";
const SHARED_TITLE = "Tanker traffic stops at the Strait of Hormuz";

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

const line = (title: string, time: string, url: string) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: new Date(`${DAY}T${time}Z`),
  fetchedAt: new Date(`${DAY}T${time}Z`),
});

type Payload = { panels: { board: string }; build: string; reader: string };

const payload = async (query = "") =>
  (await (
    await GET(new Request(`http://localhost:3472/map/board${query}`))
  ).json()) as Payload;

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
    .values([line(TEHRAN_TITLE, "12:00:00", "board-all-tehran")]);
});

beforeEach(forgetGuestCopies);

describe("the guest copy of the one map's board", () => {
  it("holds one copy for the minute, and serves it while the next minute builds its own", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T14:05:10Z`, async () => {
      const first = await payload();
      expect(first.panels.board).toContain(TEHRAN_TITLE);
      expect(first.panels.board).not.toContain(BANDAR_TITLE);
      await db
        .insert(headlines)
        .values([line(BANDAR_TITLE, "12:40:00", "board-all-bandar")]);
      vi.setSystemTime(new Date(`${DAY}T14:05:59Z`));
      const sameMinute = await payload();
      expect(sameMinute).toEqual(first);
      expect(sameMinute.panels.board).not.toContain(BANDAR_TITLE);
      expect(reads.map).toBe(1);
      vi.setSystemTime(new Date(`${DAY}T14:06:10Z`));
      expect((await payload()).panels.board).not.toContain(BANDAR_TITLE);
      expect(reads.map).toBe(2);
      await vi.waitFor(async () => {
        expect((await payload()).panels.board).toContain(BANDAR_TITLE);
      });
      expect(reads.map).toBe(2);
    });
  });

  it("answers one board holding every situation's lines", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T14:10:10Z`, async () => {
      await db
        .insert(headlines)
        .values([line(KYIV_TITLE, "12:45:00", "board-all-kyiv")]);
      const board = (await payload()).panels.board;
      expect(board).toContain(TEHRAN_TITLE);
      expect(board).toContain(KYIV_TITLE);
      expect(reads.map).toBe(1);
    });
  });

  it("is never served to a live visitor", async () => {
    visitor = guest;
    reads.map = 0;
    await clock(`${DAY}T15:05:10Z`, async () => {
      await payload();
      await db
        .insert(headlines)
        .values([line(NATANZ_TITLE, "12:50:00", "board-all-natanz")]);
      visitor = live;
      expect((await payload()).panels.board).toContain(NATANZ_TITLE);
      expect(reads.map).toBe(2);
    });
  });

  it("is never served for a query the route reads", async () => {
    visitor = guest;
    reads.map = 0;
    const source = readFileSync(join(import.meta.dirname, "route.ts"), "utf8");
    const readKeys = [
      ...new Set(
        [...source.matchAll(/searchParams\.get\("([^"]+)"\)/g)].map(
          (match) => match[1],
        ),
      ),
    ];
    expect(readKeys.length).toBeGreaterThan(0);
    expect([...readKeys].sort()).toEqual([...BOARD_QUERY_KEYS].sort());
    await clock(`${DAY}T16:05:10Z`, async () => {
      await payload();
      await db
        .insert(headlines)
        .values([line(SHARED_TITLE, "12:55:00", "board-all-shared")]);
      for (const key of readKeys) {
        expect((await payload(`?${key}=12`)).panels.board).toContain(
          SHARED_TITLE,
        );
      }
      expect((await payload()).panels.board).not.toContain(SHARED_TITLE);
      expect(reads.map).toBe(1 + readKeys.length);
    });
  });

  it("answers with the reader state the page was drawn for", async () => {
    visitor = guest;
    await clock(`${DAY}T17:05:10Z`, async () => {
      expect((await payload()).reader).toBe("out:guest");
    });
    visitor = live;
    await clock(`${DAY}T17:06:10Z`, async () => {
      expect((await payload()).reader).toBe("in:lifetime");
    });
  });
});
