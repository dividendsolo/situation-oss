import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import { flightProgress } from "./deck-data";
import {
  APEX_ZOOM,
  ARC_APEX_MAX_M,
  apexCap,
  arcApex,
  buildingsLayer,
  DEM_SOURCE,
  demoBoard,
  demoTick,
  FLAT_ZOOM,
  liftedCurve,
  MAX_PITCH,
  PITCH,
  pitchCap,
  RELIEF_LAYER,
  sky,
  TERRAIN,
  TILT_ZOOM,
  tokenBuildings,
} from "./lab-board";

const scheme = {
  bg: "#0b0c0e",
  text: "#e8eaed",
  muted: "#8b919a",
  accent: "#f5b842",
  down: "#f87171",
  orange: "#fb923c",
};

test("the terrain rides a tile template, not a TileJSON url, and the sky's fog is the ground color", () => {
  assert.equal(DEM_SOURCE.type, "raster-dem");
  assert.ok(
    Array.isArray(DEM_SOURCE.tiles) &&
      DEM_SOURCE.tiles[0].includes("{z}/{x}/{y}"),
  );
  assert.equal(DEM_SOURCE.url, undefined);
  assert.equal(TERRAIN.source, "dem");
  assert.equal(RELIEF_LAYER.type, "hillshade");
  assert.ok(PITCH >= 45 && PITCH <= 60, "the re-brief's band");
  const s = sky(scheme);
  assert.equal(s["fog-color"], scheme.bg, "no white horizon band");
  assert.equal(s["atmosphere-blend"], 0);
});

test("tokens are buildings on their place: one closed ring per box, a tint or a base when the box carries one", () => {
  const tokens = [
    { name: "Bandar Abbas", lat: 27.19, lng: 56.28, kind: "base" },
    { name: "Al Dhafra", lat: 24.25, lng: 54.55, kind: "us_base" },
    { name: "Fujairah", lat: 25.12, lng: 56.33, kind: "port" },
    { name: "Tehran", lat: 35.69, lng: 51.39, kind: "capital" },
    { name: "Dubai", lat: 25.2, lng: 55.27, kind: "city", size: 5 },
    { name: "Fordow", lat: 34.88, lng: 50.99, kind: "site" },
    { name: "Strait of Hormuz", lat: 26.57, lng: 56.45, kind: "strait" },
    { name: "Persian Gulf", lat: 27.0, lng: 51.5, kind: "waters" },
  ];
  const features = tokenBuildings(tokens);
  assert.ok(features.length >= 6);
  features.forEach((f) => {
    assert.equal(f.geometry.type, "Polygon");
    assert.ok(f.properties.elevation > 0);
    const ring = f.geometry.coordinates[0];
    assert.deepEqual(ring[0], ring.at(-1), "the ring closes");
    const token = tokens.find((t) => t.name === f.properties.name);
    ring.forEach(([lng, lat]) => {
      assert.ok(
        Number.isFinite(lng) && Number.isFinite(lat),
        `${f.properties.name} box has real coordinates`,
      );
      assert.ok(
        Math.abs(lng - token.lng) < 1 && Math.abs(lat - token.lat) < 1,
        `${f.properties.name} box sits on its place`,
      );
    });
  });
  const kinds = (k) => features.filter((f) => f.properties.kind === k);
  assert.equal(
    kinds("capital")[0].geometry.coordinates[0].length,
    11,
    "the capital rampart is a ten-point star",
  );
  assert.equal(kinds("city").length, 5, "a size-5 city is five pillars");
  const flag = kinds("us_base").filter((f) => f.properties.base);
  assert.ok(
    flag.length >= 3 &&
      flag.every(
        (f) =>
          /^#[0-9a-f]{6}$/.test(f.properties.tint) &&
          f.properties.elevation > f.properties.base,
      ),
    "the flag hangs tinted at the top of its pole",
  );
  assert.equal(
    kinds("strait").length + kinds("waters").length,
    0,
    "a strait and waters draw no building",
  );
  const layer = buildingsLayer(scheme);
  assert.equal(layer.type, "fill-extrusion");
  assert.deepEqual(
    layer.paint["fill-extrusion-color"].slice(0, 2),
    ["coalesce", ["get", "tint"]],
    "a box tint wins over the kind color",
  );
  assert.deepEqual(
    layer.paint["fill-extrusion-color"][2],
    ["match", ["get", "kind"], "capital", scheme.accent, scheme.muted],
    "only the capital is colored; every other building is the grey-white",
  );
  assert.deepEqual(layer.paint["fill-extrusion-base"], [
    "coalesce",
    ["get", "base"],
    0,
  ]);
});

test("the demo feed stages flights in the air, flights landed, hits in every state, and live beacons in the map page's own row shape", () => {
  const tokens = [
    { name: "Bandar Abbas", lat: 27.19, lng: 56.28, kind: "port" },
    { name: "Al Dhafra", lat: 24.25, lng: 54.55, kind: "us_base" },
    { name: "Sirik", lat: 26.51, lng: 57.1, kind: "base" },
    { name: "Manama", lat: 26.22, lng: 50.58, kind: "us_base" },
    { name: "Jask", lat: 25.64, lng: 57.77, kind: "base" },
    { name: "Fujairah", lat: 25.12, lng: 56.33, kind: "port" },
    { name: "Dubai", lat: 25.2, lng: 55.27, kind: "city" },
    { name: "Natanz", lat: 33.72, lng: 51.73, kind: "site" },
    { name: "Abu Dhabi", lat: 24.45, lng: 54.38, kind: "capital" },
    { name: "Strait of Hormuz", lat: 26.57, lng: 56.45, kind: "strait" },
  ];
  const now = Date.now();
  const board = demoBoard(tokens, now);
  assert.ok(board.arcs.length >= 3, "flights in the air");
  board.arcs.forEach((a) => {
    assert.ok(flightProgress(a, now) < 1, `${a.title} is still flying`);
    [
      "id",
      "from",
      "to",
      "actor",
      "target",
      "at",
      "departsAt",
      "landsAt",
      "title",
      "kind",
      "salvo",
      "count",
      "tally",
      "start",
      "open",
      "site",
      "cluster",
    ].forEach((k) => void assert.ok(k in a, `arc row carries ${k}`));
  });
  assert.ok(board.landed.length >= 2, "flights landed");
  board.landed.forEach(
    (a) => void assert.ok(flightProgress(a, now) >= 1, `${a.title} has landed`),
  );
  const states = new Set(board.hits.map((h) => h.state));
  assert.ok(
    states.has("flash") && states.has("dim") && states.has("day"),
    "hits in every state",
  );
  assert.ok(
    board.hits.some((h) => h.sea),
    "a hit at sea",
  );
  assert.ok(
    board.launches.every((l) => l.live) && board.alerts.every((a) => a.live),
    "live beacons",
  );
  assert.ok(
    board.arcs.every((a) => /\[DEMO\]/.test(a.title)) &&
      board.hits.every((h) => /\[DEMO\]/.test(h.title)),
    "every staged row says [DEMO]",
  );
  const later = now + 60 * 60 * 1000;
  const before = board.arcs.length;
  const fresh = demoTick(board, later);
  assert.ok(
    fresh.length >= 1 && fresh.every((h) => h.state === "flash"),
    "arrived flights land as flash hits",
  );
  assert.ok(board.arcs.length <= before, "arrived flights leave the air");
  assert.ok(
    board.arcs.some((a) => a.at === Math.round(later / 1000)),
    "one new flight launched now",
  );
});

test("a flight's curve rises on a half-sine to an apex that grows with the range", () => {
  const from = [56.28, 27.19],
    to = [54.55, 24.25];
  const pts = liftedCurve(from, to);
  assert.equal(pts.length, 49, "the map page's 48 steps");
  assert.deepEqual(pts[0].slice(0, 2), from);
  assert.deepEqual(pts.at(-1).slice(0, 2), to);
  assert.equal(pts[0][2], 0);
  assert.ok(Math.abs(pts.at(-1)[2]) < 1e-6, "on the ground at both ends");
  const heights = pts.map((p) => p[2]);
  assert.equal(Math.max(...heights), heights[24], "the apex is mid-flight");
  assert.ok(
    Math.abs(heights[24] - arcApex(from, to)) < 1,
    "the apex is the range's share",
  );
  assert.ok(
    arcApex([50, 25], [50.5, 25]) < arcApex(from, to),
    "a shorter range flies lower",
  );
  assert.ok(arcApex([30, 10], [60, 40]) <= ARC_APEX_MAX_M, "capped");
  assert.equal(apexCap(APEX_ZOOM), ARC_APEX_MAX_M);
  assert.equal(apexCap(APEX_ZOOM + 2), ARC_APEX_MAX_M / 4);
  assert.equal(apexCap(3), ARC_APEX_MAX_M, "zoomed out the cap holds");
  const [far0, far1] = [
    [30, 10],
    [60, 40],
  ];
  assert.ok(
    liftedCurve(far0, far1, 48, 10)[24][2] <
      liftedCurve(far0, far1, 48, 6)[24][2] / 8,
    "the same flight flies lower close up",
  );
});

test("the tilt eases flat as the camera pulls back, so a wide view never looks past the world's edge", () => {
  assert.equal(pitchCap(FLAT_ZOOM), 0);
  assert.equal(pitchCap(2), 0);
  assert.equal(pitchCap(TILT_ZOOM), MAX_PITCH);
  assert.equal(pitchCap(8), MAX_PITCH);
  const mid = pitchCap((FLAT_ZOOM + TILT_ZOOM) / 2);
  assert.ok(mid > 0 && mid < MAX_PITCH);
  for (let z = 2; z < 6; z += 0.1) assert.ok(pitchCap(z) <= pitchCap(z + 0.1));
  assert.ok(pitchCap(4.3) >= PITCH * 0.9 || pitchCap(5) >= PITCH);
});

import { boardPitch } from "./lab-board";

test("boardPitch restores the wanted tilt as the cap rises again", () => {
  assert.equal(
    boardPitch(FLAT_ZOOM, MAX_PITCH, MAX_PITCH, false),
    0,
    "flat when zoomed out",
  );
  assert.equal(
    boardPitch(8, 0, MAX_PITCH, false),
    MAX_PITCH,
    "tilt comes back on zoom in",
  );
  assert.equal(
    boardPitch(8, 0, 30, false),
    30,
    "back to the user's own tilt, not the default",
  );
});
test("boardPitch lets a tilt drag through, capped", () => {
  assert.equal(boardPitch(8, 20, MAX_PITCH, true), 20);
  assert.equal(boardPitch(FLAT_ZOOM, 40, MAX_PITCH, true), 0);
});
