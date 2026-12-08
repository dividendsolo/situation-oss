import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import {
  loadMapSituation,
  loadMapSituations,
  loadOneMapCenter,
  loadOneMapSituations,
  loadSituations,
  type MapSituation,
} from "@/config/situations";
import { aircraft, headlines, trafficCounts } from "@/db/schema";
import { channelsFor } from "@/desk/data";
import { separateDatabase, testDatabase } from "@/test/database";
import { sameMarkup } from "@/test/markup";
import { BoardView } from "./board-view";
import { type MapReading, type MapReadings, readMap, readMaps } from "./data";
import { frames, mergedWire, unionBounds } from "./merge";
import { boardHtml, scriptJson } from "./render";
import { crc32, RubyRandom, rubyRound } from "./ruby";
import { trafficMedian, trafficState } from "./traffic";

const readingsOf = (
  reading: MapReading,
  situation: MapSituation,
): MapReadings => {
  const entry = { situation, board: reading.board, lines: reading.lines };
  return {
    entries: [entry],
    lines: reading.lines,
    wire: mergedWire([entry], []),
    aircraft: reading.aircraft,
    traffic: { [situation.key]: reading.traffic ?? {} },
    bounds: [
      [situation.map.lon[0], situation.map.lat[0]],
      [situation.map.lon[1], situation.map.lat[1]],
    ],
  };
};

const NOW = new Date("2026-10-12T12:00:00Z");
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
  const line = (url: string, title: string, minutes: number) => ({
    url,
    title,
    source: "@a",
    postedAt: ago(minutes),
    fetchedAt: ago(minutes),
  });
  await db
    .insert(headlines)
    .values([
      line("u1", "Explosions in Tehran", 10),
      line("u2", "Explosions in Bandar Abbas, Iran", 90),
      line("u3", "Talks continue in Geneva on the Iran nuclear file", 20),
      line("u4", "Ukraine says Russian missiles struck Kyiv overnight", 5),
    ]);
  await db.insert(aircraft).values([
    { hex: "ae01", lat: 26, lng: 56, seenAt: ago(2) },
    { hex: "ae05", lat: 26, lng: 56, seenAt: ago(10) },
    { hex: "ae02", lat: 26, lng: 56, seenAt: ago(20) },
  ]);
  await db
    .insert(trafficCounts)
    .values([{ situationKey: "hormuz", minute: ago(1), count: 33 }]);
});

const hormuz = () => {
  const situation = loadMapSituation("hormuz");
  if (!situation) throw new Error("hormuz has no map");
  return situation;
};

describe("the map page", () => {
  it("reads only the situation's own lines, and hides the last hour from a guest", async () => {
    const live = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: true },
      NOW,
      null,
    );
    expect(live.board.log.map((h) => h.title)).toEqual([
      "Explosions in Tehran",
      "Talks continue in Geneva on the Iran nuclear file",
      "Explosions in Bandar Abbas, Iran",
    ]);
    expect(live.board.events.map((e) => e.place.name)).toContain("Tehran");
    expect(live.board.withheld).toEqual([]);

    const guest = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: false },
      NOW,
      null,
    );
    expect(guest.board.log.map((h) => h.title)).toEqual([
      "Explosions in Bandar Abbas, Iran",
    ]);
    expect(guest.board.withheld.map((h) => h.title)).toEqual([
      "Explosions in Tehran",
    ]);
  });

  it("shows the newest snapshot of aircraft, kept until the next read, and the last airliner count", async () => {
    const reading = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: true },
      NOW,
      null,
    );
    expect(reading.aircraft.map((a) => a.hex)).toEqual(["ae01", "ae05"]);
    expect(reading.traffic).toMatchObject({
      count: 33,
      state: "clear",
      box: { nm: 250, around: "the Strait of Hormuz", floor: 5000 },
    });
  });

  it("renders the wire with the map tags and a lockbox for a guest", async () => {
    const reading = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: false },
      NOW,
      null,
    );
    const html = boardHtml(
      readingsOf(reading, hormuz()),
      { live: false, ask: "start_free_week", now: NOW },
      { build: "b1", shared: null },
    );
    expect(html).toContain('data-map-target="hits"');
    expect(html).toContain("ON THE MAP");
    expect(html).toContain("1 update in the last hour");
    expect(html).toContain('data-place="Bandar Abbas"');
    expect(html).toContain('<span class="civ-log-count">2</span>');
  });

  it("stamps REPLAY on the map wire's event line, and none on a locked one", async () => {
    const live = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: true },
      NOW,
      null,
    );
    const lines = [...live.lines.values()];
    const byTitle = new Map(lines.map((line) => [line.title, line]));
    expect(byTitle.get("Explosions in Tehran")?.replay).toBe("explosion");
    expect(
      byTitle.get("Talks continue in Geneva on the Iran nuclear file")?.replay,
    ).toBeNull();
    const html = boardHtml(
      readingsOf(live, hormuz()),
      { live: true, ask: "none", now: NOW },
      { build: "b1", shared: null },
    );
    expect(html).toContain('class="wire-replay"');
    expect(html).toContain('data-replay="explosion"');

    const guest = await readMap(
      db,
      loadSituations(),
      hormuz(),
      { live: false },
      NOW,
      null,
    );
    const locked = [...guest.lines.values()].find(
      (line) => line.title === "Explosions in Tehran",
    );
    expect(locked?.replay).toBeNull();
  });

  it("draws the same board markup on the page as the minute refresh", async () => {
    for (const live of [true, false]) {
      const reading = await readMap(
        db,
        loadSituations(),
        hormuz(),
        { live },
        NOW,
        "1",
      );
      const context = { live, ask: "buy" as const, now: NOW };
      const readings = readingsOf(reading, hormuz());
      expect(
        sameMarkup(
          renderToStaticMarkup(
            createElement(BoardView, {
              readings,
              context,
              build: "b1",
              shared: 1,
              moves: false,
            }),
          ),
        ),
      ).toBe(
        sameMarkup(boardHtml(readings, context, { build: "b1", shared: 1 })),
      );
    }
  });

  it("keeps a script tag closed whatever a title says", () => {
    expect(scriptJson(["</script><b>&"])).toBe(
      '["\\u003c/script\\u003e\\u003cb\\u003e\\u0026"]',
    );
  });

  it("puts the map first in a live player, and the clock first where there is no map", () => {
    const situations = loadSituations();
    const ukraine = situations.find((s) => s.key === "ukraine");
    const debt = situations.find((s) => s.key === "us_debt");
    if (!ukraine || !debt) throw new Error("missing situations");
    const live = accessFor({ access: "lifetime", freeWeekEndsAt: null }, NOW);
    expect(channelsFor(ukraine, live)[0]?.url).toBe("/map/ukraine/embed");
    expect(channelsFor(debt, live)[0]?.url).toBe("/clock/embed");
  });
});

describe("the one map", () => {
  const plain = () => loadSituations().filter((situation) => !situation.hasMap);

  it("draws every situation that has a map, and cycles the three the config names", () => {
    expect(loadMapSituations().map((situation) => situation.key)).toEqual([
      "hormuz",
      "ukraine",
      "plague",
      "ai_hacking",
    ]);
    expect(loadOneMapSituations().map((situation) => situation.key)).toEqual([
      "hormuz",
      "ukraine",
      "ai_hacking",
    ]);
  });

  it("carries an airliner count only for the situations whose map asks for one", async () => {
    const readings = await readMaps(
      db,
      loadSituations(),
      loadOneMapSituations(),
      plain(),
      { live: true },
      NOW,
      null,
    );
    expect(Object.keys(readings.traffic)).toEqual(["hormuz", "ukraine"]);
  });

  it("carries an AI / Hacking stop, and opens the ALL view on the same ground", () => {
    const list = frames(loadOneMapSituations(), loadOneMapCenter());
    expect(list.map((frame) => [frame.key, frame.label, frame.name])).toEqual([
      ["", "ALL", "Every situation"],
      ["hormuz", "HORMUZ", "Iran / Strait of Hormuz"],
      ["ukraine", "UKRAINE", "Ukraine / Russia"],
      ["ai_hacking", "AI", "AI / Hacking"],
    ]);
    expect(list[0]).toMatchObject({
      bounds: null,
      center: [51, 30.5],
      zoom: 4.5,
      wind: 135,
    });
    expect(list[3]).toMatchObject({
      bounds: null,
      center: [-77.04, 38.9],
      zoom: 3,
    });
  });

  it("opens the ALL view at 4.5 with the Gulf strikes left of the wire at 1024", () => {
    const all = frames(loadOneMapSituations(), loadOneMapCenter())[0];
    expect(all.zoom).toBe(4.5);
    const hormuz = loadMapSituations().find(
      (situation) => situation.key === "hormuz",
    );
    const named = [
      "Tehran",
      "Bandar Abbas",
      "Strait of Hormuz",
      "Sirik",
      "Jask",
    ];
    const places = named.map((name) =>
      hormuz?.map.places?.find((place) => place.name === name),
    );
    const world = 512 * 2 ** (all.zoom ?? 0);
    const x = (lng: number) => ((lng + 180) / 360) * world;
    const y = (lat: number) =>
      (world / (2 * Math.PI)) *
      (Math.PI - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)));
    const [lng, lat] = all.center ?? [0, 0];
    const width = 1024;
    const height = 716;
    const wire = 352;
    const middle = width / 2 + (24 - (24 + wire)) / 2;
    const onScreen = places.map((place) => [
      place?.name,
      Math.round(middle + x(place?.lng ?? 0) - x(lng)),
      Math.round(height / 2 + y(place?.lat ?? 0) - y(lat)),
    ]);
    for (const [name, px, py] of onScreen) {
      expect(px, `${name} x`).toBeGreaterThanOrEqual(24);
      expect(px, `${name} x`).toBeLessThanOrEqual(width - 24 - wire);
      expect(py, `${name} y`).toBeGreaterThanOrEqual(24);
      expect(py, `${name} y`).toBeLessThanOrEqual(height - 24);
    }
  });

  it("reads every situation into one wire, each row tagged with its own situation", async () => {
    const readings = await readMaps(
      db,
      loadSituations(),
      loadMapSituations(),
      plain(),
      { live: true },
      NOW,
      null,
    );
    expect(readings.entries.map((entry) => entry.situation.key)).toEqual([
      "hormuz",
      "ukraine",
      "plague",
      "ai_hacking",
    ]);
    expect(
      readings.wire.rows.map((row) => [row.situation, row.line.title]),
    ).toEqual([
      ["ukraine", "Ukraine says Russian missiles struck Kyiv overnight"],
      ["hormuz", "Explosions in Tehran"],
      ["hormuz", "Talks continue in Geneva on the Iran nuclear file"],
      ["hormuz", "Explosions in Bandar Abbas, Iran"],
    ]);
    expect(readings.wire.counts.hormuz).toBe(3);
    expect(readings.wire.counts.ukraine).toBe(1);
    expect(readings.wire.total).toBe(4);
    expect(readings.bounds).toEqual(
      unionBounds(loadMapSituations().map((situation) => situation.map)),
    );
  });

  it("plays the ai-hacking clip on an AI / Hacking row, and cyber on a war-wire cyber row", {
    timeout: 120_000,
  }, async () => {
    const own = await separateDatabase();
    await own.insert(headlines).values([
      {
        url: "ai-breach",
        title:
          "Hackers breach a Belgian water utility, systems knocked offline",
        source: "@a",
        postedAt: ago(5),
        fetchedAt: ago(5),
      },
      {
        url: "ua-cyber",
        title: "Russia launches a cyberattack on Ukrainian state registries",
        source: "@a",
        postedAt: ago(6),
        fetchedAt: ago(6),
      },
    ]);
    const readings = await readMaps(
      own,
      loadSituations(),
      loadMapSituations(),
      plain(),
      { live: true },
      NOW,
      null,
    );
    const byUrl = new Map(
      readings.wire.rows.map((row) => [
        row.line.url,
        [row.situation, row.line.sounds, row.line.replay],
      ]),
    );
    expect(byUrl.get("ai-breach")).toEqual([
      "ai_hacking",
      ["aihacking"],
      "aihacking",
    ]);
    expect(byUrl.get("ua-cyber")).toEqual(["ukraine", ["cyber"], "cyber"]);
  });

  it("carries a situation with no map on the wire without a place", async () => {
    const readings = await readMaps(
      db,
      loadSituations(),
      [],
      plain(),
      { live: true },
      NOW,
      null,
    );
    expect(readings.entries).toEqual([]);
    expect(readings.wire.rows.every((row) => row.place === null)).toBe(true);
  });

  it("keeps a guest's last hour out of the situations with no map", async () => {
    await db.insert(headlines).values([
      {
        url: "plain-debt-recent",
        title: "National debt passes a milestone",
        source: "@a",
        postedAt: ago(20),
        fetchedAt: ago(20),
      },
      {
        url: "plain-debt-old",
        title: "National debt crosses another trillion",
        source: "@a",
        postedAt: ago(120),
        fetchedAt: ago(120),
      },
    ]);
    const guest = await readMaps(
      db,
      loadSituations(),
      [],
      plain(),
      { live: false },
      NOW,
      null,
    );
    const debt = (rows: MapReadings["wire"]["rows"]) =>
      rows.filter((row) => row.situation === "us_debt");
    const hourAgo = new Date(NOW.getTime() - 60 * MINUTE);
    expect(debt(guest.wire.rows).map((row) => row.line.title)).toEqual([
      "National debt crosses another trillion",
    ]);
    expect(
      debt(guest.wire.rows).every((row) => row.line.postedAt <= hourAgo),
    ).toBe(true);
    expect(debt(guest.wire.withheld).map((row) => row.line.title)).toEqual([
      "National debt passes a milestone",
    ]);
    expect(debt(guest.wire.rows).every((row) => row.place === null)).toBe(true);
    const html = boardHtml(
      guest,
      { live: false, ask: "start_free_week", now: NOW },
      { build: "b1", shared: null },
    );
    expect(html).toContain('data-situation="us_debt"');
    expect(html).toContain("1 update in the last hour");
  });
});

describe("the airliner count", () => {
  const run = (counts: number[], start: Date) =>
    counts.map((count, i): [Date, number] => [
      new Date(start.getTime() + i * MINUTE),
      count,
    ]);

  it("calls the airspace empty only after 10 quiet minutes in a busy hour", () => {
    const day = 24 * 60 * MINUTE;
    const busy = [1, 2, 3].flatMap((d) =>
      run(Array(10).fill(20), new Date(NOW.getTime() - d * day)),
    );
    expect(trafficState([...busy, ...run(Array(10).fill(1), NOW)])).toBe(
      "empty",
    );
    expect(trafficState([...busy, ...run(Array(9).fill(1), NOW)])).toBe(
      "clear",
    );
    expect(trafficState(run(Array(10).fill(1), NOW))).toBe("clear");
    expect(trafficMedian([...busy, ...run([5], NOW)], NOW.getUTCHours())).toBe(
      20,
    );
  });
});

describe("the Ruby pieces the port needs", () => {
  it("matches Ruby's CRC-32, random numbers and rounding", () => {
    expect(crc32("1:0:lng")).toBe(1632335238);
    const random = new RubyRandom(12345);
    expect([random.below(4), random.float(), random.below(4)]).toEqual([
      2, 0.8901547142593231, 1,
    ]);
    expect([
      rubyRound(2.675, 2),
      rubyRound(-2.5),
      rubyRound(52.21095, 4),
    ]).toEqual([2.68, -3, 52.211]);
  });
});
