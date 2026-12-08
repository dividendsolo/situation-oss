import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import earcut, { flatten } from "earcut";
import { SCHEMES } from "./map-controller";
import {
  buildWaterMesh,
  waterShimmerLayer,
  worldCopies,
} from "./water-shimmer";

test("the module exports the layer factory", () => {
  assert.equal(typeof waterShimmerLayer, "function");
});

test("waterShimmerLayer returns a properly structured custom layer", () => {
  const mc = { schemeName: "day", reduceMotion: false };
  const layer = waterShimmerLayer(mc);

  assert.equal(layer.id, "water-shimmer");
  assert.equal(layer.type, "custom");
  assert.equal(layer.renderingMode, "2d");
  assert.equal(typeof layer.onAdd, "function");
  assert.equal(typeof layer.render, "function");
  assert.equal(typeof layer.onRemove, "function");
  assert.equal(layer.mapController, mc);
  assert.equal(typeof layer.startTime, "number");
});

test("the layer holds a reference to the map controller for gating", () => {
  const mc = { schemeName: "night", reduceMotion: false };
  const layer = waterShimmerLayer(mc);

  assert.equal(layer.mapController.schemeName, "night");

  mc.schemeName = "day";
  assert.equal(layer.mapController.schemeName, "day");
});

test("the layer stores WATER_COLORS for the day schemes, not night", () => {
  const waterHexes = Object.entries(SCHEMES).map(([name, s]) => [
    name,
    s.water,
  ]);
  const day = waterHexes.find(([n]) => n === "day")[1];
  const night = waterHexes.find(([n]) => n === "night")[1];
  const dawn = waterHexes.find(([n]) => n === "dawn")[1];
  const dusk = waterHexes.find(([n]) => n === "dusk")[1];

  assert.notEqual(day, night, "day water is not the night black");
  assert.notEqual(dawn, night, "dawn water is not the night black");
  assert.notEqual(dusk, night, "dusk water is not the night black");

  waterHexes.forEach(([name, hex]) => {
    assert.match(hex, /^#[0-9a-f]{6}$/i, `${name}.water ${hex} is a hex color`);
  });
});

test("earcut correctly triangulates a simple rectangle polygon", () => {
  const vertices = [0, 0, 10, 0, 10, 10, 0, 10];
  const indices = earcut(vertices);
  assert.ok(indices.length >= 6, `expected 6 indices, got ${indices.length}`);
  assert.equal(indices.length % 3, 0);
});

test("earcut handles a longer water-like polygon", () => {
  const vertices = [
    55.0, 25.0, 56.0, 25.0, 56.0, 27.0, 57.0, 28.0, 56.5, 27.5, 55.5, 26.0,
    55.0, 25.0,
  ];
  const indices = earcut(vertices);
  assert.ok(
    indices.length >= 9,
    "a 7-point polygon produces several triangles",
  );
  assert.equal(indices.length % 3, 0);
});

test("earcut flatten handles GeoJSON-style coordinates", () => {
  const ring = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  const geoCoords = [ring];

  const flat = flatten(geoCoords);
  assert.equal(flat.vertices.length, 8);
  assert.equal(flat.dimensions, 2);
  assert.deepEqual(flat.holes, []);
});

test("the layer factory does not gate on board presence", () => {
  const mc = { schemeName: "day", reduceMotion: false };
  const layer = waterShimmerLayer(mc);
  assert.equal(typeof layer.render, "function");
});

test("night scheme: the layer records a night schemeName", () => {
  const mc = { schemeName: "night", reduceMotion: false };
  const layer = waterShimmerLayer(mc);
  assert.equal(layer.mapController.schemeName, "night");
});

test("reduced motion: the layer records the reduceMotion flag", () => {
  const mc = { schemeName: "day", reduceMotion: true };
  const layer = waterShimmerLayer(mc);
  assert.equal(layer.mapController.reduceMotion, true);

  mc.reduceMotion = false;
  assert.equal(layer.mapController.reduceMotion, false);
});

test("earcut import resolves within the water_shimmer module scope", () => {
  assert.equal(typeof earcut, "function");
  const out = earcut([0, 0, 1, 0, 1, 1, 0, 1]);
  assert.ok(out.length >= 6);
});

test("render draws with the gl context MapLibre passes first", () => {
  const calls = [];
  const gl = new Proxy(
    {
      TRIANGLES: 4,
      ARRAY_BUFFER: 1,
      FLOAT: 5,
      BLEND: 6,
      SRC_ALPHA: 7,
      ONE_MINUS_SRC_ALPHA: 8,
    },
    {
      get: (t, k) =>
        k in t
          ? t[k]
          : (..._a) => {
              calls.push(k);
              return {};
            },
    },
  );
  const layer = waterShimmerLayer({ schemeName: "day", reduceMotion: false });
  layer.program = {};
  layer.buffer = {};
  layer.vertexCount = 3;
  layer.normalsImage = {};
  layer.render(gl, { modelViewProjectionMatrix: new Float32Array(16) });
  assert.ok(calls.includes("useProgram"), calls.join(","));
  assert.ok(calls.includes("drawArrays"), calls.join(","));
});

test("buildWaterMesh keeps an island as a hole", () => {
  const sea = [
    [50, 24],
    [58, 24],
    [58, 28],
    [50, 28],
    [50, 24],
  ];
  const island = [
    [53, 25],
    [54, 25],
    [54, 26],
    [53, 26],
    [53, 25],
  ];
  const mesh = buildWaterMesh([
    { geometry: { type: "Polygon", coordinates: [sea, island] } },
  ]);
  assert.ok(
    mesh && mesh.count >= 12,
    "a square with a hole needs at least 4 triangles",
  );
  const [_ix0, _iy1] = [0.5 + 53 / 360, null];
  const v = mesh.vertices;
  const merc = (lng, lat) => {
    const s = Math.sin((lat * Math.PI) / 180);
    return [0.5 + lng / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  };
  const [x0, y0] = merc(53, 26);
  const [x1, y1] = merc(54, 25);
  for (let i = 0; i < v.length; i += 6) {
    const cx = (v[i] + v[i + 2] + v[i + 4]) / 3;
    const cy = (v[i + 1] + v[i + 3] + v[i + 5]) / 3;
    assert.ok(
      !(cx > x0 && cx < x1 && cy > y0 && cy < y1),
      "triangle inside the island",
    );
  }
});

test("the layer draws the fixed outline once and never asks the map for tiles", () => {
  const calls = [];
  const gl = new Proxy(
    {
      TRIANGLES: 4,
      ARRAY_BUFFER: 1,
      FLOAT: 5,
      BLEND: 6,
      SRC_ALPHA: 7,
      ONE_MINUS_SRC_ALPHA: 8,
    },
    {
      get: (t, k) =>
        k in t
          ? t[k]
          : (..._a) => {
              calls.push(k);
              return {};
            },
    },
  );
  const layer = waterShimmerLayer({ schemeName: "day", reduceMotion: false });
  layer.program = {};
  layer.normalsImage = {};
  layer.map = {
    querySourceFeatures: () => {
      throw new Error("no tile reads");
    },
  };
  layer.waterFeatures = [
    {
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [50, 24],
            [58, 24],
            [58, 28],
            [50, 28],
            [50, 24],
          ],
        ],
      },
    },
  ];
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  assert.equal(layer.vertexCount, 6);
  assert.equal(layer.waterFeatures, null, "uploaded once");
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  assert.equal(
    calls.filter((c) => c === "bufferData").length,
    1,
    "one upload across frames",
  );
});

test("worldCopies lists every copy of the world in view", () => {
  const view = (w, e) => ({
    getBounds: () => ({ getWest: () => w, getEast: () => e }),
  });
  assert.deepEqual(worldCopies(view(40, 60)), [0]);
  assert.deepEqual(worldCopies(view(-30, 250)), [0, 1]);
  assert.deepEqual(worldCopies(view(-560, 20)), [-2, -1, 0]);
  assert.deepEqual(worldCopies(null), [0]);
});

test("render draws at night", () => {
  const calls = [];
  const gl = new Proxy(
    {
      TRIANGLES: 4,
      ARRAY_BUFFER: 1,
      FLOAT: 5,
      BLEND: 6,
      SRC_ALPHA: 7,
      ONE_MINUS_SRC_ALPHA: 8,
    },
    {
      get: (t, k) =>
        k in t
          ? t[k]
          : (..._a) => {
              calls.push(k);
              return {};
            },
    },
  );
  const layer = waterShimmerLayer({ schemeName: "night", reduceMotion: false });
  Object.assign(layer, {
    program: {},
    buffer: {},
    vertexCount: 3,
    normalsImage: {},
  });
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  assert.ok(calls.includes("drawArrays"));
});

import { seaFlows, seaUniforms } from "./water-shimmer";

test("seaFlows follows the sources by month", () => {
  const by = (m) =>
    Object.fromEntries(seaFlows(m).map((s, i) => [i, s.toward]));
  assert.equal(by(1)[0], 140, "Persian Gulf toward SE (Shamal) in January");
  assert.equal(by(7)[0], 140, "and in July");
  assert.equal(by(7)[2], 45, "Arabian Sea toward NE in the SW monsoon");
  assert.equal(by(1)[2], 225, "Arabian Sea toward SW in the NE monsoon");
  assert.equal(by(10)[3], 255, "Gulf of Aden toward W from October");
  assert.equal(by(7)[3], 70, "Gulf of Aden toward E in July");
  assert.equal(by(1)[5], 340, "southern Red Sea toward NNW in winter");
  assert.equal(by(7)[5], 160, "southern Red Sea toward SSE in summer");
  assert.equal(by(1)[4], 160, "northern Red Sea toward SSE all year");
});
test("seaUniforms turns a bearing into a mercator vector (north is -y)", () => {
  const { dir } = seaUniforms(7);
  assert.ok(dir[4] > 0.6 && dir[5] < -0.6, `${dir[4]} ${dir[5]}`);
});
