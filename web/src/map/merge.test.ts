import { describe, expect, it } from "vitest";
import type { MapSituation } from "@/config/situations";
import type { DeskLine } from "@/desk/lines";
import { Board, type BoardLine, type BoardMapConfig } from "./board";
import { ALL, frames, mergedWire, plainWire, unionBounds } from "./merge";

const NOW = 1_800_000_000;
const ago = (minutes: number) => NOW - minutes * 60;

const lines = (id: number, title: string, minutes: number): BoardLine => ({
  id,
  title,
  source: "@a",
  at: ago(minutes),
  mediaType: null,
});

const desk = (id: number, title: string, minutes: number): DeskLine => ({
  id,
  url: `https://x.test/${id}`,
  title,
  source: "@a",
  postedAt: new Date(ago(minutes) * 1000),
  editedAt: null,
  fresh: false,
  sounds: [],
  replay: null,
  mediaType: null,
  mediaUrl: null,
  quoteAuthor: null,
  quoteText: null,
});

const HORMUZ_MAP: BoardMapConfig = {
  lon: [34, 62],
  lat: [12, 38],
  places: [{ name: "Tehran", lat: 35.69, lng: 51.39, kind: "capital" }],
};

const UKRAINE_MAP: BoardMapConfig = { lon: [22, 51], lat: [42, 57] };

const WORLD_MAP: BoardMapConfig = { lon: [-170, 180], lat: [-56, 76] };

const situationOf = (key: string, map: BoardMapConfig): MapSituation => ({
  key,
  name: key,
  short: key,
  seoTitle: null,
  seoDescription: null,
  map: { ...map, column: { center: [48, 27.2], zoom: 3.35 } },
  stats: null,
});

const withoutCamera = (key: string, map: BoardMapConfig): MapSituation => ({
  ...situationOf(key, map),
  map,
});

describe("the one map's wire", () => {
  it("reads every situation's lines newest first, each tagged with its situation", () => {
    const hormuz = [lines(1, "Explosions in Tehran", 10)];
    const ukraine = [lines(2, "Missiles struck Kyiv", 5)];
    const wire = mergedWire(
      [
        {
          situation: situationOf("hormuz", HORMUZ_MAP),
          board: new Board(HORMUZ_MAP, hormuz, NOW, NOW),
          lines: new Map([[1, desk(1, "Explosions in Tehran", 10)]]),
        },
        {
          situation: situationOf("ukraine", UKRAINE_MAP),
          board: new Board(UKRAINE_MAP, ukraine, NOW, NOW),
          lines: new Map([[2, desk(2, "Missiles struck Kyiv", 5)]]),
        },
      ],
      [],
    );
    expect(wire.rows.map((row) => [row.situation, row.line.id])).toEqual([
      ["ukraine", 2],
      ["hormuz", 1],
    ]);
    expect(wire.rows[1]?.place?.name).toBe("Tehran");
    expect(wire.counts).toEqual({ hormuz: 1, ukraine: 1, [ALL]: 2 });
    expect(wire.total).toBe(2);
  });

  it("counts each situation's own rows, and holds the last hour in the lockbox", () => {
    const hormuz = [lines(1, "Explosions in Tehran", 10)];
    const ukraine = [lines(2, "Missiles struck Kyiv", 90)];
    const wire = mergedWire(
      [
        {
          situation: situationOf("hormuz", HORMUZ_MAP),
          board: new Board(HORMUZ_MAP, hormuz, ago(60), NOW),
          lines: new Map([[1, desk(1, "Explosions in Tehran", 10)]]),
        },
        {
          situation: situationOf("ukraine", UKRAINE_MAP),
          board: new Board(UKRAINE_MAP, ukraine, ago(60), NOW),
          lines: new Map([[2, desk(2, "Missiles struck Kyiv", 90)]]),
        },
      ],
      [],
    );
    expect(wire.rows.map((row) => row.line.id)).toEqual([2]);
    expect(wire.withheld.map((row) => [row.situation, row.line.id])).toEqual([
      ["hormuz", 1],
    ]);
    expect(wire.counts).toEqual({ hormuz: 1, ukraine: 1, [ALL]: 2 });
  });

  it("puts a situation with no map on the wire without a place", () => {
    const all = new Map([
      [1, desk(1, "The debt ceiling", 3)],
      [2, desk(2, "Gold at a record", 9)],
    ]);
    const plain = plainWire(all, "us_debt", new Date(NOW * 1000));
    expect(plain.rows.map((row) => row.line.id)).toEqual([1, 2]);
    expect(plain.rows[0]?.place).toBeNull();
    expect(plain.rows[0]?.mapped).toBe(false);
    expect(plain.withheld).toEqual([]);
    const wire = mergedWire([], [plain]);
    expect(wire.counts).toEqual({ us_debt: 2, [ALL]: 2 });
    expect(wire.rows.map((row) => row.situation)).toEqual([
      "us_debt",
      "us_debt",
    ]);
  });

  it("keeps a situation with no map's last hour in its own lockbox", () => {
    const all = new Map([
      [1, desk(1, "The debt ceiling", 10)],
      [2, desk(2, "Gold at a record", 90)],
    ]);
    const plain = plainWire(all, "us_debt", new Date(ago(60) * 1000));
    expect(plain.rows.map((row) => row.line.id)).toEqual([2]);
    expect(plain.withheld.map((row) => row.line.id)).toEqual([1]);
    const wire = mergedWire([], [plain]);
    expect(wire.rows.map((row) => [row.situation, row.line.id])).toEqual([
      ["us_debt", 2],
    ]);
    expect(wire.withheld.map((row) => [row.situation, row.line.id])).toEqual([
      ["us_debt", 1],
    ]);
    expect(wire.counts).toEqual({ us_debt: 2, [ALL]: 2 });
    expect(wire.total).toBe(2);
  });
});

describe("the one map's frames", () => {
  it("opens the ALL view at 4.5, centered on the ground every map covers", () => {
    const hormuz = situationOf("hormuz", HORMUZ_MAP);
    const ukraine = situationOf("ukraine", UKRAINE_MAP);
    expect(unionBounds([hormuz.map, ukraine.map])).toEqual([
      [22, 12],
      [62, 57],
    ]);
    const list = frames([hormuz, ukraine]);
    expect(list.map((frame) => frame.key)).toEqual(["", "hormuz", "ukraine"]);
    expect(list[0]).toMatchObject({
      label: "ALL",
      name: "Every situation",
      bounds: null,
      center: [42, 34.5],
      zoom: 4.5,
    });
  });

  it("keeps a situation frame with its own zoom", () => {
    const list = frames([situationOf("hormuz", HORMUZ_MAP)]);
    expect(list[1]).toMatchObject({
      label: "HORMUZ",
      center: [48, 27.2],
      zoom: 3.35,
      bounds: null,
    });
  });

  it("opens the ALL view at 4.5 on the centre the one map names", () => {
    const hormuz = situationOf("hormuz", HORMUZ_MAP);
    const ukraine = situationOf("ukraine", UKRAINE_MAP);
    expect(frames([hormuz, ukraine], [51, 30.5])[0]).toMatchObject({
      bounds: null,
      center: [51, 30.5],
      zoom: 4.5,
    });
  });

  it("leaves the ALL view unrouted when no situation has a map", () => {
    const list = frames([]);
    expect(list[0]).toMatchObject({ bounds: null, center: null, zoom: 4.5 });
  });

  it("anchors the ALL view on the stops that frame a region, not the world", () => {
    const hormuz = {
      ...situationOf("hormuz", HORMUZ_MAP),
      map: { ...HORMUZ_MAP, wind: 135 },
    };
    const ukraine = situationOf("ukraine", UKRAINE_MAP);
    const aiHacking = withoutCamera("ai_hacking", WORLD_MAP);
    const list = frames([hormuz, ukraine, aiHacking]);
    expect(list.map((frame) => frame.key)).toEqual([
      ALL,
      "hormuz",
      "ukraine",
      "ai_hacking",
    ]);
    expect(list[0]).toMatchObject({
      label: "ALL",
      bounds: null,
      center: [42, 34.5],
      zoom: 4.5,
      wind: 135,
    });
  });

  it("frames a stop that names no camera on its own map", () => {
    const aiHacking = withoutCamera("ai_hacking", WORLD_MAP);
    const list = frames([situationOf("hormuz", HORMUZ_MAP), aiHacking]);
    expect(list[2]).toEqual({
      key: "ai_hacking",
      label: "AI_HACKING",
      name: "ai_hacking",
      bounds: [
        [-170, -56],
        [180, 76],
      ],
      center: null,
      zoom: null,
      wind: null,
      stats: false,
    });
    expect(frames([aiHacking])[0]).toMatchObject({ center: [5, 10] });
  });
});
