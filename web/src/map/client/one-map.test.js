import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  ALL,
  frameFor,
  heatFor,
  itemsFor,
  keeps,
  nextSituation,
  wireCountFor,
} from "./one-map.js";

describe("the one map's toggle", () => {
  it("cycles ALL, then each situation the toggle names, then back to ALL", () => {
    const keys = [ALL, "hormuz", "ukraine"];
    assert.equal(nextSituation(keys, ALL), "hormuz");
    assert.equal(nextSituation(keys, "hormuz"), "ukraine");
    assert.equal(nextSituation(keys, "ukraine"), ALL);
  });

  it("holds on ALL when nothing is on the cycle, and recovers from an unknown key", () => {
    assert.equal(nextSituation([], "hormuz"), ALL);
    assert.equal(nextSituation([ALL, "hormuz"], "nowhere"), ALL);
  });

  it("keeps every situation on ALL, and only one situation on a chosen one", () => {
    assert.equal(keeps(ALL, "hormuz"), true);
    assert.equal(keeps(ALL, "ukraine"), true);
    assert.equal(keeps("hormuz", "hormuz"), true);
    assert.equal(keeps("hormuz", "ukraine"), false);
    assert.equal(keeps("hormuz", undefined), true);
  });
});

describe("the one map's reading", () => {
  const rows = [
    { situation: "hormuz", title: "Tehran" },
    { situation: "ukraine", title: "Kyiv" },
    { situation: "hormuz", title: "Bandar Abbas" },
  ];

  it("filters the map's events and the wire to the chosen situation", () => {
    assert.deepEqual(itemsFor(rows, "hormuz"), [rows[0], rows[2]]);
    assert.deepEqual(itemsFor(rows, ALL), rows);
  });

  it("leaves an untagged item on every situation", () => {
    assert.deepEqual(itemsFor([{ title: "The debt clock" }], "hormuz"), [
      { title: "The debt clock" },
    ]);
  });

  it("filters the heat rows, which carry their situation last", () => {
    const heat = [
      [56, 26, 0.4, "hormuz"],
      [30, 50, 0.9, "ukraine"],
    ];
    assert.deepEqual(heatFor(heat, "hormuz"), [heat[0]]);
    assert.deepEqual(heatFor(heat, ALL), heat);
  });

  it("shows the chosen situation's own wire count", () => {
    assert.equal(wireCountFor({ "": 9, hormuz: 4, ukraine: 5 }, ALL), 9);
    assert.equal(wireCountFor({ "": 9, hormuz: 4 }, "hormuz"), 4);
    assert.equal(wireCountFor({ "": 9 }, "plague"), 0);
  });

  it("frames each choice from its own frame, and falls back to the drawn bounds", () => {
    const frames = [
      {
        key: ALL,
        bounds: [
          [22, 12],
          [62, 57],
        ],
      },
      { key: "hormuz", center: [48, 27.2], zoom: 3.35 },
    ];
    const bounds = [
      [34, 12],
      [62, 38],
    ];
    const column = { center: [48, 27.2], zoom: 3.35 };
    assert.deepEqual(frameFor(frames, ALL, bounds, column), {
      bounds: frames[0].bounds,
    });
    assert.deepEqual(frameFor(frames, "hormuz", bounds, column), {
      center: [48, 27.2],
      zoom: 3.35,
    });
    assert.deepEqual(frameFor(frames, "plague", bounds, column), {
      center: [48, 27.2],
      zoom: 3.35,
    });
    assert.deepEqual(frameFor([], ALL, bounds, null), { bounds });
  });

  it("frames the ALL view on its own camera, not the bounds it covers", () => {
    const bounds = [
      [34, 12],
      [62, 38],
    ];
    const list = [
      { key: ALL, bounds: null, center: [42, 34.5], zoom: 4.5 },
      { key: "hormuz", bounds: null, center: [48, 27.2], zoom: 3.35 },
    ];
    assert.deepEqual(frameFor(list, ALL, bounds, {}), {
      center: [42, 34.5],
      zoom: 4.5,
    });
    assert.deepEqual(frameFor(list, "hormuz", bounds, {}), {
      center: [48, 27.2],
      zoom: 3.35,
    });
  });
});
