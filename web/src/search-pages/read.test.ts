import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { headlines, quotes, trafficCounts } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { testDatabase } from "@/test/database";
import {
  CYBER_ATTACK_MAP,
  HORMUZ_MAP,
  IRAN_WAR_MAP,
  SEVERE_WEATHER,
  UKRAINE_WAR_MAP,
} from "./pages";
import { searchPageData } from "./read";

let db: Awaited<ReturnType<typeof testDatabase>>;
let counter = 0;
let minute = 0;

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  forgetGuestCopies();
  await db.delete(headlines);
  await db.delete(trafficCounts);
  await db.delete(quotes);
});

const freshNow = () => {
  minute += 5;
  return new Date(Date.UTC(2026, 10, 9, 12, minute));
};

const minutesBefore = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60 * 1000);

const line = (title: string, at: Date, source = "@KyivIndependent") => {
  counter += 1;
  return {
    url: `https://example.com/search-${counter}`,
    title,
    source,
    postedAt: at,
    fetchedAt: at,
  };
};

describe("a search page's live data", () => {
  it("lists the places and the lines a guest sees, never the last hour", async () => {
    const now = freshNow();
    await db
      .insert(headlines)
      .values([
        line("Russian missile strike hits Kharkiv", minutesBefore(now, 180)),
        line("Drone attack on Odesa port", minutesBefore(now, 10)),
      ]);

    const data = await searchPageData(db, UKRAINE_WAR_MAP, now);

    expect(data.readerAt).toEqual(minutesBefore(now, 60));
    expect(data.lines.map((one) => one.title)).toEqual([
      "Russian missile strike hits Kharkiv",
    ]);
    expect(data.places.map((place) => place.name)).toContain("Kharkiv");
    expect(data.places.map((place) => place.name)).not.toContain("Odesa");
    expect(data.aircraft).toBeNull();
    expect(data.oil).toEqual([]);
  });

  it("counts the reports per place over the week, not only the last day", async () => {
    const now = freshNow();
    await db
      .insert(headlines)
      .values([
        line(
          "Russian missile strike hits Kharkiv",
          minutesBefore(now, 3 * 24 * 60),
        ),
        line("Drone attack hits Kharkiv overnight", minutesBefore(now, 120)),
        line(
          "Missile strike hits Lviv in western Ukraine",
          minutesBefore(now, 5 * 24 * 60),
        ),
      ]);

    const data = await searchPageData(db, UKRAINE_WAR_MAP, now);

    expect(
      data.places.map(({ name, reports, at }) => ({ name, reports, at })),
    ).toEqual([
      { name: "Kharkiv", reports: 2, at: minutesBefore(now, 120) },
      { name: "Lviv", reports: 1, at: minutesBefore(now, 5 * 24 * 60) },
    ]);
  });

  it("splits the Iran wire's places: land on the Iran page, the water on the Hormuz page", async () => {
    const now = freshNow();
    await db
      .insert(headlines)
      .values([
        line(
          "Israeli air strike hits Isfahan in Iran",
          minutesBefore(now, 120),
          "@PressTV",
        ),
        line(
          "Tanker attacked in the Strait of Hormuz",
          minutesBefore(now, 150),
          "@PressTV",
        ),
      ]);

    const iran = await searchPageData(db, IRAN_WAR_MAP, now);
    const hormuz = await searchPageData(db, HORMUZ_MAP, now);

    const names = (places: { name: string }[]) =>
      places.map((place) => place.name);
    expect(names(iran.places)).toContain("Isfahan");
    expect(names(iran.places)).not.toContain("Strait of Hormuz");
    expect(names(hormuz.places)).toContain("Strait of Hormuz");
    expect(names(hormuz.places)).not.toContain("Isfahan");
    expect(iran.places.every((place) => !place.atSea)).toBe(true);
    expect(hormuz.places.every((place) => place.atSea)).toBe(true);
  });

  it("gives the Hormuz page the aircraft over the strait and the oil price", async () => {
    const now = freshNow();
    await db.insert(trafficCounts).values([
      { situationKey: "hormuz", minute: minutesBefore(now, 90), count: 12 },
      { situationKey: "hormuz", minute: minutesBefore(now, 89), count: 14 },
    ]);
    await db.insert(quotes).values([
      {
        source: "cnbc",
        symbol: "@LCO.1",
        price: 81.25,
        changePct: 1.5,
        fetchedAt: minutesBefore(now, 5),
      },
    ]);

    const data = await searchPageData(db, HORMUZ_MAP, now);

    expect(data.aircraft?.count).toBe(13);
    expect(data.oil.map((entry) => entry.label)).toEqual(["BRENT"]);
  });

  it("never shows the Hormuz page the aircraft from the hour only the desk shows", async () => {
    const now = freshNow();
    const thisHour = new Date(
      Math.floor(now.getTime() / 3_600_000) * 3_600_000,
    );
    await db.insert(trafficCounts).values([
      { situationKey: "hormuz", minute: minutesBefore(now, 120), count: 12 },
      {
        situationKey: "hormuz",
        minute: minutesBefore(thisHour, 5),
        count: 999,
      },
    ]);

    const data = await searchPageData(db, HORMUZ_MAP, now);

    expect(data.aircraft?.count).toBe(12);
  });
});

describe("the pages whose situation the map does not put a place on", () => {
  const WIRE_PAGES = [
    {
      page: CYBER_ATTACK_MAP,
      wire: "AI and hacking wire",
      title: "Ransomware attack takes down hospitals in the United States",
      source: "@vxunderground",
    },
    {
      page: SEVERE_WEATHER,
      wire: "severe weather wire",
      title: "Tornado warning for Palm Beach County until 10 PM",
      source: "@ryanhallyall",
    },
  ];

  it("carry the wire, no places, and date what changed with the wire's own lines", async () => {
    const now = freshNow();
    await db
      .insert(headlines)
      .values([
        ...WIRE_PAGES.map((one) =>
          line(one.title, minutesBefore(now, 120), one.source),
        ),
        line(
          "A quiet line the guest's hour still holds back",
          minutesBefore(now, 10),
          "@OpenAI",
        ),
      ]);

    for (const one of WIRE_PAGES) {
      const data = await searchPageData(db, one.page, now);

      expect(data.places, one.page.path).toEqual([]);
      expect(
        data.lines.map((line) => line.title),
        one.page.path,
      ).toEqual([one.title]);
      expect(data.change, one.page.path).toMatch(
        new RegExp(
          `^In the last 24 hours the ${one.wire} carried 1 line; the newest is 9 November 2026, at \\d{2}:\\d{2} UTC\\.$`,
        ),
      );
    }
  });

  it("count every line of the last 24 hours, not only the ten on the page", async () => {
    const now = freshNow();
    await db
      .insert(headlines)
      .values(
        Array.from({ length: 24 }, (_, n) =>
          line(
            `Ransomware attack number ${n} hits a hospital network`,
            minutesBefore(now, 70 + n * 50),
            "@vxunderground",
          ),
        ),
      );

    const data = await searchPageData(db, CYBER_ATTACK_MAP, now);

    expect(data.lines).toHaveLength(10);
    expect(data.change).toMatch(
      /^In the last 24 hours the AI and hacking wire carried 24 lines; /,
    );
  });
});
