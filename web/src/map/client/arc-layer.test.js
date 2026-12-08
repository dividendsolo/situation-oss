import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import {
  arcAlong,
  arcLayer,
  arcNormals,
  buildArcMesh,
  GHOST_OPACITY,
  groundUnder,
  HIT_PX,
  mercatorAt,
  nearestArc,
  projectPath,
  viewSize,
} from "./arc-layer";
import { liftedCurve } from "./lab-board";

const EARTH_CIRCUMFERENCE = 40075016.6855785;
const STRIDE = 8;

function fakeGl(extra = {}) {
  const calls = [];
  const gl = new Proxy(
    {
      FLOAT: 5,
      ARRAY_BUFFER: 1,
      TRIANGLES: 4,
      BLEND: 6,
      SRC_ALPHA: 7,
      ONE_MINUS_SRC_ALPHA: 8,
      DEPTH_TEST: 9,
      VERTEX_SHADER: 10,
      FRAGMENT_SHADER: 11,
      DYNAMIC_DRAW: 12,
      drawingBufferWidth: 800,
      drawingBufferHeight: 600,
      ...extra,
    },
    {
      get: (target, key) =>
        key in target
          ? target[key]
          : (..._args) => {
              calls.push(key);
              return {};
            },
    },
  );
  return { gl, calls };
}

function fakeMap({
  zoom = 6,
  terrain = null,
  elevation = 0,
  pixelRatio = 1,
  unproject = null,
} = {}) {
  return {
    getZoom: () => zoom,
    getTerrain: () => terrain,
    getPixelRatio: () => pixelRatio,
    queryTerrainElevation: () => elevation,
    unproject,
  };
}

const CLIP_MATRIX = new Float32Array([
  2, 0, 0, 0, 0, 2, 0, 0, 0, 40, 1, 0, -1, -1, 0, 1,
]);

function seaLevelUnproject(width, height) {
  return ([x, y]) => ({
    lng: (x / width - 0.5) * 360,
    lat:
      ((2 * Math.atan(Math.exp((0.5 - (1 - y / height)) * 2 * Math.PI)) -
        Math.PI / 2) *
        180) /
      Math.PI,
  });
}

function fakeController({
  arcs = [],
  focused = null,
  ghost = null,
  dashStep = 0,
  schemeName = "night",
} = {}) {
  return {
    hasArcsTarget: true,
    arcsTarget: { textContent: JSON.stringify(arcs) },
    arcs,
    focused,
    ghost,
    dashStep,
    schemeName,
  };
}

const ARC = {
  id: 7,
  kind: "missile",
  open: false,
  from: [50, 25],
  to: [56, 27],
};

test("mercatorAt puts lng/lat in the mercator square and altitude in conformal z", () => {
  const [x, y, z] = mercatorAt(0, 0, 0);
  assert.equal(x, 0.5);
  assert.ok(Math.abs(y - 0.5) < 1e-12, `${y}`);
  assert.equal(z, 0);
  const [, , high] = mercatorAt(0, 0, 1000);
  assert.ok(Math.abs(high - 1000 / EARTH_CIRCUMFERENCE) < 1e-12, `${high}`);
  const [, , far] = mercatorAt(0, 60, 1000);
  assert.ok(
    far > high,
    "a metre is a longer mercator step the further from the equator",
  );
});

test("arcNormals are unit perpendiculars of the mercator path", () => {
  const normals = arcNormals([
    [0, 0, 0],
    [1, 0, 0],
    [2, 0, 0],
  ]);
  normals.forEach(([nx, ny]) => {
    assert.ok(Math.abs(Math.hypot(nx, ny) - 1) < 1e-12, `${nx} ${ny}`);
  });
  assert.ok(Math.abs(normals[1][0]) < 1e-12, `${normals[1][0]}`);
  assert.equal(
    Math.abs(normals[1][1]),
    1,
    "eastward path: normal is north-south",
  );
});

test("arcAlong accumulates the mercator length of the path", () => {
  const along = arcAlong([
    [0, 0, 0],
    [3, 0, 0],
    [3, 4, 0],
  ]);
  assert.deepEqual([...along], [0, 3, 7]);
});

test("buildArcMesh builds a tapered ribbon at lifted heights", () => {
  const curveAt = (from, to) => liftedCurve(from, to, 48, 6);
  const mesh = buildArcMesh([ARC], { curveAt, elevation: () => 0 });
  assert.equal(mesh.paths.length, 1);
  assert.equal(mesh.paths[0].id, 7);
  assert.equal(mesh.vertices.length, mesh.count * STRIDE);
  assert.equal(
    mesh.count,
    16 * 3 * 6,
    "16 taper pieces, 3 quads each, 6 vertices",
  );

  const first = mesh.vertices.slice(0, STRIDE);
  assert.equal(
    first[5],
    (0.6 + 1.9 / 16) / 2,
    "the first piece is the thinnest",
  );
  assert.equal(first[6], 0.12 + 0.83 / 16, "and the faintest");
  assert.equal(first[7], 0, "the arc starts at zero along");

  const last = mesh.vertices.slice(mesh.vertices.length - STRIDE);
  assert.equal(last[5], 1.25, "the last piece is the widest");
  assert.ok(Math.abs(last[6] - 0.95) < 1e-6, `${last[6]}`);

  let apex = 0;
  let apexZ = -Infinity;
  let along = 0;
  for (let i = 0; i < mesh.vertices.length; i += STRIDE) {
    along = Math.max(along, mesh.vertices[i + 7]);
    if (mesh.vertices[i + 2] > apexZ) {
      apexZ = mesh.vertices[i + 2];
      apex = mesh.vertices[i + 7];
    }
  }
  assert.ok(apexZ > 0, "the ribbon is lifted off the ground");
  const midArc = apex / along;
  assert.ok(midArc > 0.4 && midArc < 0.6, `the apex is mid-arc, got ${midArc}`);
});

test("buildArcMesh adds the terrain elevation under every vertex", () => {
  const curveAt = (from, to) => liftedCurve(from, to, 48, 6);
  const flat = buildArcMesh([ARC], { curveAt, elevation: () => 0 });
  const lifted = buildArcMesh([ARC], { curveAt, elevation: () => 1000 });
  assert.ok(
    lifted.vertices[2] > flat.vertices[2],
    "a raised ground raises the ribbon",
  );
  assert.ok(
    Math.abs(
      lifted.vertices[2] -
        flat.vertices[2] -
        1000 / (EARTH_CIRCUMFERENCE * Math.cos((25 * Math.PI) / 180)),
    ) < 1e-12,
  );
});

test("buildArcMesh skips jets and open arcs, as the geojson source does", () => {
  const curveAt = (from, to) => liftedCurve(from, to, 48, 6);
  const mesh = buildArcMesh(
    [{ ...ARC, id: 1, kind: "jets" }, { ...ARC, id: 2, open: true }, ARC],
    { curveAt, elevation: () => 0 },
  );
  assert.deepEqual(
    mesh.paths.map((p) => p.id),
    [7],
  );
});

test("buildArcMesh fades the ghost ribbon", () => {
  const curveAt = (from, to) => liftedCurve(from, to, 48, 6);
  const mesh = buildArcMesh([ARC], {
    curveAt,
    elevation: () => 0,
    opacity: GHOST_OPACITY,
  });
  const first = mesh.vertices.slice(0, STRIDE);
  assert.ok(
    Math.abs(first[6] - (0.12 + 0.83 / 16) * GHOST_OPACITY) < 1e-6,
    `${first[6]}`,
  );
});

test("projectPath maps a mercator point to the viewport through the matrix", () => {
  const identity = new Float32Array([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
  ]);
  const [x, y] = projectPath([[0.5, 0.5, 0]], identity, 800, 600);
  assert.equal(x, 600);
  assert.equal(y, 150);
});

test("nearestArc picks the arc the pointer is over, and nothing far away", () => {
  const paths = [
    { id: 1, points: new Float32Array([0, 0, 100, 0]) },
    { id: 2, points: new Float32Array([0, 100, 100, 100]) },
  ];
  assert.equal(nearestArc(paths, { x: 50, y: 4 }), 1);
  assert.equal(nearestArc(paths, { x: 50, y: 96 }), 2);
  assert.equal(nearestArc(paths, { x: 50, y: 50 }), null);
  assert.equal(nearestArc(paths, { x: 50, y: HIT_PX + 2 }), null);
});

test("arcLayer returns a custom 3d layer", () => {
  const layer = arcLayer(fakeController());
  assert.equal(layer.id, "arcs-3d");
  assert.equal(layer.type, "custom");
  assert.equal(layer.renderingMode, "3d");
  assert.equal(typeof layer.onAdd, "function");
  assert.equal(typeof layer.render, "function");
  assert.equal(typeof layer.onRemove, "function");
  assert.equal(typeof layer.hitTest, "function");
});

test("onAdd compiles the program with the gl context MapLibre passes first", () => {
  const { gl, calls } = fakeGl();
  const layer = arcLayer(fakeController());
  layer.onAdd(fakeMap(), gl);
  assert.ok(calls.includes("createShader"), calls.join(","));
  assert.ok(calls.includes("linkProgram"), calls.join(","));
});

test("render uploads the mesh and draws it through MapLibre's matrix", () => {
  const { gl, calls } = fakeGl();
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap(), gl);
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  assert.ok(calls.includes("bufferData"), "the mesh is uploaded");
  assert.ok(calls.includes("useProgram"), calls.join(","));
  assert.ok(calls.includes("drawArrays"), calls.join(","));
  assert.equal(layer.screenPaths.length, 1, "the picker keeps the screen path");
});

test("render rebuilds only when the arcs, the focus, the ghost or the terrain change", () => {
  const { gl, calls } = fakeGl();
  const mapController = fakeController({ arcs: [ARC] });
  const layer = arcLayer(mapController);
  layer.onAdd(fakeMap(), gl);
  const options = {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  };
  layer.render(gl, options);
  const after = calls.filter((c) => c === "bufferData").length;
  layer.render(gl, options);
  assert.equal(
    calls.filter((c) => c === "bufferData").length,
    after,
    "a second frame uploads nothing",
  );
  mapController.arcs = [ARC, { ...ARC, id: 8 }];
  mapController.arcsTarget.textContent = JSON.stringify(mapController.arcs);
  layer.render(gl, options);
  assert.equal(
    calls.filter((c) => c === "bufferData").length,
    after + 1,
    "new arcs rebuild the mesh",
  );
});

test("render draws the ghost ribbon over the live one", () => {
  const { gl, calls } = fakeGl();
  const mapController = fakeController({
    arcs: [],
    focused: 7,
    ghost: { arcs: [ARC] },
  });
  const layer = arcLayer(mapController);
  layer.onAdd(fakeMap(), gl);
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  assert.equal(layer.paths.length, 1, "the ghost arc is drawn");
  assert.ok(calls.includes("drawArrays"), calls.join(","));
});

test("the focused arc is the only live arc drawn", () => {
  const layer = arcLayer(
    fakeController({ arcs: [ARC, { ...ARC, id: 8 }], focused: 8 }),
  );
  layer.map = fakeMap();
  layer.gl = fakeGl().gl;
  layer.buildMesh();
  assert.deepEqual(
    layer.paths.map((p) => p.id),
    [8],
  );
});

test("render does nothing without a matrix", () => {
  const { gl, calls } = fakeGl();
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap(), gl);
  layer.render(gl, {});
  assert.equal(calls.filter((c) => c === "drawArrays").length, 0);
});

test("viewSize is the canvas in CSS pixels, not device pixels", () => {
  const { gl } = fakeGl();
  assert.deepEqual(viewSize(gl, 1), [800, 600]);
  assert.deepEqual(viewSize(gl, 2), [400, 300]);
  assert.deepEqual(viewSize(gl, 0), [800, 600], "a missing pixel ratio is one");
});

test("viewSize reads the canvas CSS size, which survives a clamped pixel ratio", () => {
  const { gl } = fakeGl({
    canvas: { clientWidth: 2560, clientHeight: 1400 },
  });
  assert.deepEqual(
    viewSize(gl, 2),
    [2560, 1400],
    "MapLibre clamps the ratio at maxCanvasSize, so the buffer is not the CSS size",
  );
});

test("the picker works in CSS pixels, so a HiDPI canvas still picks its arcs", () => {
  const { gl } = fakeGl();
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap({ pixelRatio: 2 }), gl);
  layer.render(gl, { defaultProjectionData: { mainMatrix: CLIP_MATRIX } });

  const [mx, my] = mercatorAt(ARC.from[0], ARC.from[1]);
  const [x, y] = layer.screenPaths[0].points;
  assert.ok(Math.abs(x - mx * 400) < 0.01, `x is a CSS pixel: ${x}`);
  assert.ok(Math.abs(y - (1 - my) * 300) < 0.01, `y is a CSS pixel: ${y}`);
  assert.equal(layer.hitTest({ x, y }), 7, "the pointer on the drawn arc hits");
  assert.equal(
    layer.hitTest({ x: x * 2, y: y * 2 }),
    null,
    "device pixels are not where the pointer is",
  );
});

test("groundUnder returns the ground point the camera draws the lifted point at", () => {
  const project = (lng, lat, altitude) => [
    lng * 10,
    1000 - lat * 10 - altitude / 2,
  ];
  const unproject = (x, y) => [x / 10, (1000 - y) / 10];
  const flat = () => 0;
  const ground = () => 300;

  assert.deepEqual(
    groundUnder([10, 20, 1000], {
      project,
      unproject,
      elevation: flat,
    }),
    [10, 70],
    "a lifted point lands on the ground under it",
  );
  assert.deepEqual(
    groundUnder([10, 20, 0], { project, unproject, elevation: flat }),
    [10, 20],
    "a point on the ground is left where it is",
  );

  const lifted = groundUnder([10, 20, 1000], {
    project,
    unproject,
    elevation: ground,
  });
  assert.deepEqual(
    project(lifted[0], lifted[1], 300),
    [100, 150],
    "the terrain under the point is corrected for",
  );
});

test("liftToGround puts a flyer on the ground the camera draws its arc at", () => {
  const { gl } = fakeGl();
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap({ unproject: seaLevelUnproject(800, 600) }), gl);
  layer.render(gl, { defaultProjectionData: { mainMatrix: CLIP_MATRIX } });

  const [lng, lat] = layer.liftToGround([[52, 26, 120_000]])[0];
  assert.ok(Math.abs(lng - 52) < 1e-4, `the longitude is unchanged: ${lng}`);
  assert.ok(
    Math.abs(lat - 26) > 1,
    `the ground under a lifted point is not the point itself: ${lat}`,
  );

  const airborne = projectPath(
    [mercatorAt(52, 26, 120_000)],
    CLIP_MATRIX,
    800,
    600,
  );
  const drawn = projectPath([mercatorAt(lng, lat, 0)], CLIP_MATRIX, 800, 600);
  assert.ok(
    Math.hypot(drawn[0] - airborne[0], drawn[1] - airborne[1]) < 0.01,
    `the ground point draws where the arc flies: ${drawn} vs ${airborne}`,
  );
});

test("liftToGround leaves the curve on the ground before the first frame", () => {
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap({ unproject: seaLevelUnproject(800, 600) }), fakeGl().gl);
  assert.deepEqual(layer.liftToGround([[52, 26, 120_000]]), [[52, 26]]);
});

test("onRemove releases the program and the buffer", () => {
  const { gl, calls } = fakeGl();
  const layer = arcLayer(fakeController({ arcs: [ARC] }));
  layer.onAdd(fakeMap(), gl);
  layer.render(gl, {
    defaultProjectionData: { mainMatrix: new Float32Array(16) },
  });
  layer.onRemove(fakeMap(), gl);
  assert.equal(layer.program, null);
  assert.equal(layer.buffer, null);
  assert.equal(layer.vertexCount, 0);
  assert.ok(calls.includes("deleteProgram"), calls.join(","));
  assert.ok(calls.includes("deleteBuffer"), calls.join(","));
});
