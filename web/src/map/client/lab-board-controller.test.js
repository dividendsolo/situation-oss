import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import { FLAT_ZOOM, MOBILE, PITCH, pitchCap } from "./lab-board";
import LabBoardController from "./lab-board-controller";
import MapController from "./map-controller";

function boardHarness({ reducedMotionJump = false } = {}) {
  const events = {};
  const addSourceCalls = [];
  const addLayerCalls = [];
  const terrainLog = [];
  const opened = [];
  const easeToCalls = [];
  let tcu = null;

  globalThis.window = {
    matchMedia: (q) => ({ matches: q !== MOBILE }),
    location: { search: "" },
  };

  const map = {
    _terrain: { source: "dem", exaggeration: 1.4 },
    getTerrain() {
      return this._terrain;
    },
    setTerrain(t) {
      this._terrain = t;
      terrainLog.push(t ? t.source : null);
    },
    _clamp: true,
    setCenterClampedToGround(v) {
      this._clamp = v;
    },
    getZoom() {
      return 4.3;
    },
    getCanvas() {
      return { addEventListener() {}, removeEventListener() {} };
    },
    getLayer() {
      return true;
    },
    once(event, handler) {
      events[event] = handler;
    },
    on(event, handler) {
      if (event !== "move" && event !== "pitchstart" && event !== "pitchend") {
        events[event] = handler;
      }
    },
    off() {},
    getSource() {
      return null;
    },
    getStyle() {
      return {
        layers: [{ id: "water" }, { id: "tokens" }],
        findIndex(fn) {
          return this.layers.findIndex(fn);
        },
      };
    },
    addSource(name, src) {
      addSourceCalls.push([name, src]);
    },
    addLayer(layer, before) {
      addLayerCalls.push([layer, before]);
    },
    setSky() {},
    setMaxPitch() {},
    getPitch() {
      return 0;
    },
    easeTo(options = {}) {
      easeToCalls.push(options);
      if (reducedMotionJump) events.moveend?.();
    },
    fitBounds() {
      return {};
    },
    setPaintProperty() {},
    dragRotate: { _pitchWithRotate: false, enable() {} },
    touchZoomRotate: { enableRotation() {} },
    keyboard: { enableRotation() {} },
    queryTerrainElevation() {
      return 0;
    },
    getPixelRatio() {
      return 1;
    },
    unproject() {
      return { lng: 1, lat: 2 };
    },
    setTransformCameraUpdate(fn) {
      tcu = fn;
    },
  };
  map.getStyle().layers.findIndex = (fn) => {
    for (let i = 0; i < map.getStyle().layers.length; i++) {
      if (fn(map.getStyle().layers[i])) return i;
    }
    return -1;
  };

  const controller = Object.assign(new LabBoardController(), {
    map,
    mapController: {
      announceOpened: () => opened.push("opened"),
      schemeName: "night",
      boundsValue: [
        [55, 25],
        [57, 27],
      ],
      fit() {
        return 0.1;
      },
      offset() {
        return [-176, 0];
      },
      placesValue: [],
      reduceMotion: false,
      recolor() {},
      key: MapController.prototype.key,
      home: MapController.prototype.home,
      homeIn: null,
      arcsGeojson: () => ({ type: "FeatureCollection", features: [] }),
      curve: () => [],
    },
    demo: false,
    armed: false,
  });

  return {
    controller,
    map,
    events,
    opened,
    terrainLog,
    addSourceCalls,
    addLayerCalls,
    easeToCalls,
    get tcu() {
      return tcu;
    },
  };
}

test("the board keeps terrain switched on at every zoom, with the center free of the ground", () => {
  const board = boardHarness();
  const { controller, map, events, opened, terrainLog } = board;

  controller.build();
  const tcu = board.tcu;

  assert.equal(
    typeof events.zoom,
    "undefined",
    "no separate zoom handler for terrain (was the cause of the northward jump)",
  );

  assert.equal(typeof tcu, "function", "transformCameraUpdate is set up");

  assert.equal(
    opened.length,
    0,
    "the opening is not announced while the camera is still tilting",
  );
  events.moveend();
  assert.equal(
    opened.length,
    1,
    "the board announces the opening when its tilt finishes",
  );

  assert.equal(terrainLog.length, 1, "terrain is set once, at build");
  assert.equal(terrainLog.at(-1), "dem", "terrain is on from the first frame");
  assert.equal(map._terrain.source, "dem", "terrain is the DEM source");
  assert.equal(
    map._clamp,
    false,
    "the center is never clamped to the ground, so a drag cannot change the zoom",
  );

  for (const zoom of [2, FLAT_ZOOM, FLAT_ZOOM + 0.15, FLAT_ZOOM + 0.3, 8]) {
    const before = terrainLog.length;
    tcu({ zoom, pitch: 55 });
    assert.equal(
      terrainLog.length,
      before,
      `transformCameraUpdate leaves terrain alone at zoom ${zoom}`,
    );
    assert.equal(
      map._terrain.source,
      "dem",
      `terrain stays on at zoom ${zoom}`,
    );
    assert.equal(map._clamp, false, `the clamp stays off at zoom ${zoom}`);
  }
});

test("a tilt that jumps instead of easing still announces the opening", () => {
  const { controller, opened } = boardHarness({ reducedMotionJump: true });

  controller.build();

  assert.equal(
    opened.length,
    1,
    "the board waits for the moveend of the tilt it is about to start",
  );
});

test("the opening tilt eases in over 700ms when the reader allows motion", () => {
  const { controller, easeToCalls } = boardHarness();

  controller.build();

  assert.deepEqual(easeToCalls[0], { pitch: PITCH, duration: 700 });
});

test("the opening tilt is instant under reduced motion, as its home move is", () => {
  const board = boardHarness();
  board.controller.mapController.reduceMotion = true;

  board.controller.build();

  assert.deepEqual(board.easeToCalls[0], { pitch: PITCH, duration: 0 });
});

test("the 3D board draws its arcs in real 3D geometry, not the flat line layer", () => {
  const { controller, map, addLayerCalls } = boardHarness();

  controller.build();

  const arcs = addLayerCalls.find(([layer]) => layer.id === "arcs-3d");
  assert.ok(arcs, "the board adds the 3D arc layer");
  assert.equal(arcs[0].type, "custom");
  assert.equal(arcs[0].renderingMode, "3d");
  assert.equal(arcs[1], "arcs", "and it takes the flat arcs layer's slot");
  assert.equal(controller.arcLayer.mapController, controller.mapController);
  assert.equal(typeof controller.onHover, "function");
  assert.equal(typeof map.getCanvas().addEventListener, "function");
});

test("the 3D board flies its flyers along the arcs' lifted track", () => {
  const { controller, map } = boardHarness();

  controller.build();
  controller.arcLayer.map = map;
  controller.arcLayer.matrix = new Float32Array(16);
  controller.arcLayer.viewport = [800, 600];
  map.getZoom = () => 6;

  assert.deepEqual(
    controller.mapController.curve([55, 25], [57, 27], 4),
    [
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
    ],
    "every point of the curve goes through the layer's 3D lift",
  );
});

test("a board that cannot tilt announces the opening the moment it builds", () => {
  globalThis.window = {
    matchMedia: (q) => ({ matches: q === MOBILE }),
    location: { search: "" },
  };
  const opened = [];
  const controller = Object.assign(new LabBoardController(), {
    map: {
      once() {},
      on() {},
      getLayer: () => true,
      setPaintProperty() {},
    },
    mapController: {
      announceOpened: () => opened.push("opened"),
      schemeName: "night",
    },
    demo: false,
    armed: false,
  });

  controller.build();

  assert.equal(
    opened.length,
    1,
    "a map with no tilt to wait for is open as soon as the board is built",
  );
});

test("a board whose map never comes up announces the opening when it gives up", () => {
  vi.useFakeTimers();
  try {
    const opened = [];
    const controller = Object.assign(new LabBoardController(), {
      tries: 0,
      application: {
        getControllerForElementAndIdentifier: () => ({
          announceOpened: () => opened.push("opened"),
        }),
      },
      element: {},
    });

    controller.arm();
    vi.advanceTimersByTime(100 * 60);

    assert.deepEqual(
      opened,
      ["opened"],
      "a map that never arrives still frees the switch",
    );
  } finally {
    vi.useRealTimers();
  }
});

test("the pitch still eases flat at the flat zoom, with no terrain condition left", () => {
  for (let step = 0; step <= 20; step++) {
    const z = 2 + step * 0.05;
    if (z <= FLAT_ZOOM) {
      assert.equal(pitchCap(z), 0, `at zoom ${z}: the camera is flat`);
    } else {
      assert.ok(pitchCap(z) > 0, `at zoom ${z}: the camera can tilt`);
    }
  }
  assert.ok(pitchCap(FLAT_ZOOM + 0.5) > 0, "the cap opens above flat");
});

test("the 3D home lands on the view's own frame, tilted", () => {
  const board = boardHarness();
  board.controller.mapController.frameNow = () => ({
    center: [42, 34.5],
    zoom: 4.5,
  });

  board.controller.build();
  const tilts = board.easeToCalls.length;
  board.controller.mapController.home();

  assert.equal(board.easeToCalls.length, tilts + 1, "one move, not a fit too");
  assert.deepEqual(board.easeToCalls.at(-1), {
    center: [42, 34.5],
    zoom: 4.5,
    offset: [-176, 0],
    pitch: PITCH,
    bearing: 0,
    duration: 700,
  });
});

test("Enter on the 3D map lands on the tilted home at once, and the HOME click keeps 700ms", () => {
  const board = boardHarness();
  board.controller.mapController.frameNow = () => ({
    center: [42, 34.5],
    zoom: 4.5,
  });
  board.controller.build();

  board.controller.mapController.key({
    key: "Enter",
    target: { closest: () => null },
  });
  assert.deepEqual(board.easeToCalls.at(-1), {
    center: [42, 34.5],
    zoom: 4.5,
    offset: [-176, 0],
    pitch: PITCH,
    bearing: 0,
    duration: 0,
  });

  board.controller.mapController.home();
  assert.equal(board.easeToCalls.at(-1).duration, 700);
});

test("a view with no frame camera keeps the 3D bounds fit", () => {
  const board = boardHarness();
  board.controller.mapController.frameNow = () => ({
    bounds: [
      [55, 25],
      [57, 27],
    ],
  });
  const fits = [];
  board.map.fitBounds = (bounds, options) => fits.push([bounds, options]);

  board.controller.build();
  board.controller.mapController.home();

  assert.deepEqual(fits.at(-1), [
    [55, 25, 57, 27],
    { padding: 0.1, pitch: PITCH, bearing: 0, duration: 700 },
  ]);
});
