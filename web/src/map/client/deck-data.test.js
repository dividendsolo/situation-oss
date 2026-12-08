import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import {
  boxRing,
  buildings,
  cityBoxes,
  curve,
  distanceKm,
  flightProgress,
  GHOST_MS,
  ghostT,
  parseBoard,
  pointAt,
  soundFor,
  TOKEN,
} from "./deck-data";

const BOARD_FRAME = `
<script type="application/json" data-map-target="arcs">[{"id":1,"from":[51.68,32.65],"to":[35.0,31.8],"actor":"Iran","target":"Israel","at":1720000000,"title":"Iran launches missiles at Israel","kind":"missile","speed":3000,"salvo":true,"count":3,"tally":null,"start":0.0}]</script>
<script type="application/json" data-map-target="landed">[]</script>
<script type="application/json" data-map-target="hits">[{"key":"Tehran","name":"Tehran","sea":false,"id":2,"lng":51.39,"lat":35.69,"state":"flash","title":"Explosions in Tehran"}]</script>`;

test("parseBoard reads the board frame's JSON blocks by name", () => {
  const board = parseBoard(BOARD_FRAME);
  assert.equal(board.arcs.length, 1);
  assert.equal(board.arcs[0].actor, "Iran");
  assert.equal(board.arcs[0].kind, "missile");
  assert.deepEqual(board.landed, []);
  assert.equal(board.hits[0].name, "Tehran");
});

test("every token kind is a building, not a box", () => {
  for (const kind of [
    "base",
    "us_base",
    "port",
    "capital",
    "city",
    "site",
    "strait",
    "waters",
  ]) {
    const spec = TOKEN[kind];
    assert.ok(spec, `${kind} has a building spec`);
    if (["strait", "waters"].includes(kind)) {
      assert.equal(spec.boxes.length, 0, `${kind} is a label alone`);
      return;
    }
    assert.ok(spec.boxes.length >= 1, `${kind} has at least one box`);
    assert.ok(spec.color.length === 3, `${kind} uses a palette RGB color`);
    spec.boxes.forEach((b, i) => {
      assert.ok(
        b.w > 0 && b.h > 0 && b.d > 0,
        `${kind} box ${i} has solid dimensions`,
      );
    });
  }
  const signature = (kind) =>
    TOKEN[kind].boxes
      .map((b) => `${b.w}x${b.h}x${b.d}@${b.x || 0},${b.y || 0}`)
      .join("|");
  const kinds = Object.keys(TOKEN).filter((k) => TOKEN[k].boxes.length);
  for (const kind of kinds) {
    for (const other of kinds) {
      if (kind !== other) {
        assert.notEqual(
          signature(kind),
          signature(other),
          `${kind} and ${other} are the same shape`,
        );
      }
    }
  }
  assert.ok(
    TOKEN.base.boxes[0].w > TOKEN.base.boxes[0].d * 4,
    "the runway strip is long and thin",
  );
  assert.equal(
    TOKEN.capital.boxes[0].star,
    5,
    "the capital is a five-bastion star fort",
  );
  assert.ok(
    TOKEN.capital.boxes.at(-1).h > TOKEN.capital.boxes[0].h * 5,
    "the keep stands well above the rampart",
  );
});

test("buildings places each token's stack at its place", () => {
  const tokens = [
    { name: "Tehran", lat: 35.69, lng: 51.39, kind: "capital" },
    { name: "Bandar Abbas", lat: 27.19, lng: 56.28, kind: "port" },
    { name: "Al Dhafra", lat: 24.25, lng: 54.55, kind: "us_base" },
    { name: "Persian Gulf", lat: 27.0, lng: 51.5, kind: "waters" },
  ];
  const list = buildings(tokens);
  assert.equal(list.length, 4, "one building per token");
  list.forEach((b) => {
    assert.ok(
      Array.isArray(b.position) && b.position.length === 2,
      `${b.name} carries a position`,
    );
    assert.ok(Array.isArray(b.boxes), `${b.name} carries its box stack`);
    assert.ok(b.color.length === 3, `${b.name} carries a palette color`);
  });
  const capital = list.find((b) => b.kind === "capital");
  const port = list.find((b) => b.kind === "port");
  assert.deepEqual(
    capital.position,
    [51.39, 35.69],
    "the stack sits at the token's lng/lat",
  );
  assert.deepEqual(port.position, [56.28, 27.19]);
});

test("boxRing puts a box on the ground at the place, in meters", () => {
  const place = { name: "Tehran", lat: 35.69, lng: 51.39, kind: "capital" };
  const box = { w: 12000, h: 500, d: 12000 };
  const ring = boxRing(place, box);
  assert.equal(ring.length, 5, "a box ring is closed");
  assert.deepEqual(ring[0], ring.at(-1), "the box ring closes");
  assert.equal(ring.elevation, 500);
  const dLng = 6000 / (111320 * Math.cos((35.69 * Math.PI) / 180));
  const dLat = 6000 / 111320;
  assert.ok(
    Math.abs(ring[0][0] - (51.39 - dLng)) < 1e-9,
    "west edge at half the width",
  );
  assert.ok(
    Math.abs(ring[0][1] - (35.69 - dLat)) < 1e-9,
    "south edge at half the depth",
  );
  assert.ok(
    Math.abs(ring[2][0] - (51.39 + dLng)) < 1e-9,
    "east edge at half the width",
  );
  assert.ok(
    Math.abs(ring[2][1] - (35.69 + dLat)) < 1e-9,
    "north edge at half the depth",
  );
});

test("an arc's position comes from the server's departs-at and lands-at (#387)", () => {
  const pts = curve([50, 30], [55, 30]);
  const arc = {
    from: [50, 30],
    to: [55, 30],
    departsAt: 1_800_000_000,
    landsAt: 1_800_000_300,
  };
  const positionAt = (seconds) =>
    pointAt(pts, flightProgress(arc, (arc.departsAt + seconds) * 1000));
  assert.equal(
    flightProgress(arc, arc.departsAt * 1000),
    0,
    "it leaves at departs-at",
  );
  const mid = positionAt(150);
  assert.deepEqual(mid.tip, pts[24], "half way along at the midpoint");
  assert.ok(
    Math.abs(positionAt(75).tip[0] - 51.25) < 0.3,
    "a quarter of the way in is a quarter along",
  );
  assert.equal(
    flightProgress(arc, arc.landsAt * 1000),
    1,
    "at lands-at it is landed",
  );
  assert.ok(
    flightProgress(arc, (arc.landsAt + 60) * 1000) > 1,
    "and it stays landed",
  );
  assert.equal(
    flightProgress({ ...arc, landsAt: arc.departsAt }, arc.departsAt * 1000),
    1,
    "an arc with no flight at all is landed",
  );
});

test("ghostT loops the hover replay like the current map's ghost", () => {
  const phase = 0.5;
  const missile = ghostT({ kind: "missile", start: 0.25 }, phase);
  assert.ok(
    Math.abs(missile - 0.625) < 1e-9,
    "from the arc's start fraction, halfway through the loop",
  );
  const jets = ghostT({ kind: "jets", start: 0.25 }, phase);
  assert.ok(
    Math.abs(jets - 0.5) < 1e-9,
    "a jets flight always loops from the origin",
  );
});

test("curve bows the same way as the current map's arcs", () => {
  const pts = curve([50, 30], [55, 30]);
  assert.deepEqual(pts[0], [50, 30]);
  assert.deepEqual(pts[pts.length - 1], [55, 30]);
  const mid = pts[Math.floor(pts.length / 2)];
  assert.ok(
    Math.abs(mid[0] - 52.5) < 1e-9 && Math.abs(mid[1] - 30.45) < 1e-9,
    "the bow sits 0.18 of the chord off the left",
  );
});

test("soundFor hooks a landed flight's replay into the existing clips", () => {
  assert.deepEqual(soundFor({ kind: "missile" }), ["missile"]);
  assert.deepEqual(soundFor({ kind: "drone" }), ["drone"]);
  assert.deepEqual(soundFor({ kind: "jets" }), ["jets", "explosion"]);
});

test("distanceKm is the same great-circle distance the map uses", () => {
  const km = distanceKm([50, 30], [55, 30]);
  assert.ok(
    km > 400 && km < 500,
    "five degrees of longitude at 30N is ~481 km",
  );
});

test("the replay constant matches the current map", () => {
  assert.equal(GHOST_MS, 4000);
});

test("the US base flies a small flag: a pole beside the runway, red, white, and blue at its top", () => {
  const boxes = TOKEN.us_base.boxes;
  const pole = boxes.find((b) => b.w < 500 && b.h > 5000);
  assert.ok(pole, "a thin tall pole");
  const flag = boxes.filter((b) => b.base);
  assert.ok(flag.length >= 3, "the flag hangs off the ground");
  assert.ok(
    flag.every((b) => b.base + b.h <= pole.h + 1),
    "the flag sits at the top of the pole",
  );
  const tints = flag.map((b) => b.tint);
  assert.ok(
    tints.includes("#b22234") &&
      tints.includes("#ffffff") &&
      tints.includes("#3c3b6e"),
    "red, white, and blue",
  );
  assert.ok(
    boxes.slice(0, 3).every((b) => !b.tint),
    "the base itself keeps the kind color",
  );
});

test("a city is one to five pillars by size, on a ring, stable per name", () => {
  for (let size = 1; size <= 5; size++) {
    const boxes = cityBoxes("Anytown", size);
    assert.equal(boxes.length, size, `size ${size} draws ${size} pillars`);
    boxes.forEach(
      (b) =>
        void assert.ok(
          b.w >= 5000 && b.w === b.d && b.h >= 6000,
          "each pillar is a square tower",
        ),
    );
  }
  assert.equal(cityBoxes("Anytown", 9).length, 5, "size caps at five");
  const seeded = cityBoxes("Dubai");
  assert.ok(
    seeded.length >= 1 && seeded.length <= 5,
    "no size: the name seeds a count",
  );
  assert.deepEqual(
    cityBoxes("Dubai"),
    seeded,
    "the same name draws the same skyline every time",
  );
  assert.notDeepEqual(
    cityBoxes("Isfahan", 3),
    cityBoxes("Shiraz", 3),
    "two cities of one size differ in their pillars",
  );
  const three = cityBoxes("Anytown", 3);
  assert.ok(
    new Set(three.map((b) => `${b.x},${b.y}`)).size === 3,
    "pillars spread on the ring, not in a row",
  );
  assert.equal(
    buildings([
      { name: "Minab", lat: 27.15, lng: 57.08, kind: "city", size: 1 },
    ])[0].boxes.length,
    1,
    "buildings() draws the sized cluster",
  );
});
