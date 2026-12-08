import { describe, expect, it } from "vitest";
import { loadSituations } from "@/config/situations";
import { fitAltitude, OPENING_VIEW } from "./camera";
import {
  type Box,
  dotBox,
  type LabelSide,
  labelBox,
  layoutLabels,
  overlaps,
  type PinOnScreen,
  projectPlace,
} from "./pins";
import { globePlaces } from "./places";

const LABEL_HEIGHT_PX = 22;

const LABEL_CHAR_PX = 8;

const LABEL_PAD_PX = 16;

const STAGES = [
  { width: 1440, height: 765 },
  { width: 425, height: 705 },
];

const FACING_THE_SCREEN = Math.cos(Math.PI / 3);

const ROOM = { width: 800, height: 600 };

const places = globePlaces(loadSituations());

const pin = (x: number, y: number, width = 70): PinOnScreen => ({
  x,
  y,
  shown: true,
  width,
  height: LABEL_HEIGHT_PX,
});

const boxesOf = (pins: PinOnScreen[], sides: (LabelSide | null)[]) =>
  pins.flatMap((one, index) => {
    if (!one.shown) return [];
    const side = sides[index];
    const own: Box[] = [dotBox(one)];
    return side ? [...own, labelBox(one, side)] : own;
  });

const clashes = (pins: PinOnScreen[], sides: (LabelSide | null)[]) => {
  const found: string[] = [];
  pins.forEach((a, i) => {
    pins.forEach((b, j) => {
      if (j <= i || !a.shown || !b.shown) return;
      const mine = boxesOf([a], [sides[i]]);
      const theirs = boxesOf([b], [sides[j]]);
      if (mine.some((box) => theirs.some((other) => overlaps(box, other)))) {
        found.push(`${places[i]?.key ?? i}/${places[j]?.key ?? j}`);
      }
    });
  });
  return found;
};

describe("the globe's pin labels", () => {
  it("puts a lone label on the right of its dot", () => {
    expect(layoutLabels([pin(100, 100)], ROOM)).toEqual(["right"]);
  });

  it("moves a label that would cover a neighbour's label", () => {
    const pins = [pin(100, 100), pin(140, 104)];
    const sides = layoutLabels(pins, ROOM);
    expect(sides).not.toContain(null);
    expect(sides).not.toEqual(["right", "right"]);
    expect(clashes(pins, sides)).toEqual([]);
  });

  it("keeps the side a label had while it still fits", () => {
    const pins = [pin(100, 100), pin(400, 100)];
    expect(layoutLabels(pins, ROOM, ["above", "below"])).toEqual([
      "above",
      "below",
    ]);
  });

  it("drops a label to its dot when no side is free", () => {
    const pins = [
      pin(120, 100),
      pin(80, 100),
      pin(100, 80),
      pin(100, 120),
      pin(100, 100, 30),
    ];
    const sides = layoutLabels(pins, ROOM);
    expect(sides[4]).toBeNull();
    expect(clashes(pins, sides)).toEqual([]);
  });

  it("turns a label away from the edge of the stage", () => {
    expect(layoutLabels([pin(790, 300)], ROOM)).toEqual(["left"]);
    expect(layoutLabels([pin(5, 300)], ROOM)).toEqual(["right"]);
    expect(layoutLabels([pin(400, 595, 790)], ROOM)).toEqual(["above"]);
  });

  it("lays out no label for a place behind the globe", () => {
    const behind = { ...pin(100, 100), shown: false };
    expect(layoutLabels([behind], ROOM)).toEqual([null]);
  });

  it("finds the place under the view in the middle of the stage", () => {
    const stage = { width: 425, height: 705 };
    const view = { lat: 20, lng: -90, altitude: 2 };
    const middle = projectPlace({ lat: 20, lng: -90 }, view, stage);
    expect(middle.x).toBeCloseTo(212.5);
    expect(middle.y).toBeCloseTo(352.5);
    expect(middle.shown).toBe(true);
    const east = projectPlace({ lat: 20, lng: -60 }, view, stage);
    expect(east.x).toBeGreaterThan(middle.x);
    const north = projectPlace({ lat: 50, lng: -90 }, view, stage);
    expect(north.y).toBeLessThan(middle.y);
    expect(projectPlace({ lat: -20, lng: 90 }, view, stage).shown).toBe(false);
  });

  for (const stage of STAGES) {
    it(`keeps every pin clear of the others and every facing pin named, all the way round at ${stage.width}x${stage.height}`, () => {
      const altitude = fitAltitude(stage.width, stage.height);
      let sides: (LabelSide | null)[] = [];
      const faults: string[] = [];
      const unnamed = new Set<string>();
      for (let step = 0; step < 720; step += 1) {
        const view = { lat: OPENING_VIEW.lat, lng: step / 2 - 180, altitude };
        const pins = places.map((place) => ({
          ...projectPlace(place, view, stage),
          width: place.short.length * LABEL_CHAR_PX + LABEL_PAD_PX,
          height: LABEL_HEIGHT_PX,
        }));
        sides = layoutLabels(pins, stage, sides);
        for (const clash of clashes(pins, sides))
          faults.push(`${view.lng} ${clash}`);
        pins.forEach((one, index) => {
          if (one.facing > FACING_THE_SCREEN && !sides[index]) {
            unnamed.add(places[index].key);
          }
        });
      }
      expect(places).toHaveLength(6);
      expect(faults).toEqual([]);
      expect([...unnamed]).toEqual([]);
    });
  }
});
