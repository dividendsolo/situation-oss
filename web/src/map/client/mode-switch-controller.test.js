import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import { MAP_OPENED_EVENT } from "./map-controller";
import ModeSwitchController, {
  FLIP_MS,
  REVEAL_CAP_MS,
  STEP_MS,
  switchingTo,
  switchUrl,
  TILE_PX,
  tileGrid,
  withoutSwitch,
} from "./mode-switch-controller";

function fakeMap({ opened = false } = {}) {
  const listeners = new Map();
  return {
    dataset: opened ? { mapOpened: "true" } : {},
    addEventListener(type, fn, options) {
      listeners.set(type, { fn, options, runs: 0 });
    },
    removeEventListener(type, fn) {
      if (listeners.get(type)?.fn === fn) listeners.delete(type);
    },
    fire(type) {
      const listener = listeners.get(type);
      if (!listener) return;
      listener.runs += 1;
      if (listener.options?.once) listeners.delete(type);
      listener.fn({ type });
    },
    listener(type) {
      return listeners.get(type) ?? null;
    },
  };
}

function switchingController(map) {
  const overlay = {
    classes: new Set(["closed"]),
    clientWidth: 640,
    clientHeight: 480,
    classList: {
      contains: (name) => overlay.classes.has(name),
      remove: (...names) => {
        for (const name of names) overlay.classes.delete(name);
      },
      add: (name) => overlay.classes.add(name),
    },
    removed: false,
    remove() {
      this.removed = true;
    },
  };
  const unlocked = [];
  const controller = Object.assign(new ModeSwitchController(), {
    element: {
      closest: () => map,
      querySelectorAll: () => [],
    },
    overlay,
    lock: (on) => unlocked.push(on),
  });
  return { controller, overlay, unlocked };
}

test("the tile grid covers the whole map, the last row and column past the edge", () => {
  const { cols, rows, delays } = tileGrid(1000, 700);
  assert.equal(cols, Math.ceil(1000 / TILE_PX));
  assert.equal(rows, Math.ceil(700 / TILE_PX));
  assert.ok(
    cols * TILE_PX >= 1000 && rows * TILE_PX >= 700,
    "no uncovered strip",
  );
  assert.equal(delays.length, cols * rows);
});

test("the wave runs along the diagonal: the top-left first, the bottom-right last", () => {
  const { cols, rows, delays, span } = tileGrid(256, 128);
  assert.equal(cols, 4);
  assert.equal(rows, 2);
  const step = span / (cols + rows - 2);
  assert.ok(
    step <= STEP_MS,
    `a diagonal starts ${step}ms after the one before`,
  );
  assert.deepEqual(
    delays,
    [0, 1, 2, 3, 1, 2, 3, 4].map((n) => n * step),
  );
  assert.equal(span, Math.max(...delays), "the span is the last tile's delay");
});

test("a wide desktop map starts loading the new mode within a quarter second of the click", () => {
  const { span } = tileGrid(1400, 800);
  assert.ok(span + FLIP_MS <= 250, `waits ${span + FLIP_MS}ms`);
});

test("the wave spans at most 50ms whatever the screen size", () => {
  for (const [width, height] of [
    [390, 844],
    [1400, 800],
    [2560, 1440],
    [5120, 2880],
  ]) {
    const { delays, span } = tileGrid(width, height);
    assert.ok(span <= 50, `${width}x${height} spans ${span}ms`);
    assert.equal(span, Math.max(...delays));
  }
});

test("every tile flip in the stylesheet runs as long as FLIP_MS", () => {
  const sheet = readFileSync(join(__dirname, "../../app/map/map.css"), "utf8");
  const flips = [...sheet.matchAll(/animation: map-tile-[a-z-]+ (\d+)ms/g)];
  assert.equal(flips.length, 4);
  for (const [, ms] of flips) assert.equal(Number(ms), FLIP_MS);
});

test("the reveal flips the tiles away on the ease-out curve", () => {
  const sheet = readFileSync(join(__dirname, "../../app/map/map.css"), "utf8");
  assert.match(sheet, /animation: map-tile-out \d+ms var\(--ease-out\)/);
});

test("a tiny map still gets one tile", () => {
  const { cols, rows } = tileGrid(0, 0);
  assert.equal(cols, 1);
  assert.equal(rows, 1);
});

test("only a button for the other mode switches", () => {
  const button = (value, pressed) => ({
    value,
    getAttribute: (name) => (name === "aria-pressed" ? String(pressed) : null),
  });
  assert.equal(switchingTo(button("3d", false)), "3D");
  assert.equal(switchingTo(button("2d", false)), "2D");
  assert.equal(
    switchingTo(button("3d", true)),
    null,
    "the current mode: nothing to switch",
  );
  assert.equal(switchingTo(null), null, "a submit with no button");
});

test("the one-shot switch flag leaves the URL, the mode and the stream stay", () => {
  assert.equal(
    withoutSwitch("http://x.test/map/hormuz?view=3d&switch=1&v=abc"),
    "http://x.test/map/hormuz?view=3d&v=abc",
  );
  assert.equal(
    withoutSwitch("http://x.test/map/hormuz?view=2d"),
    "http://x.test/map/hormuz?view=2d",
  );
});

test("the map's opened signal clears the cover before the cap", () => {
  vi.useFakeTimers();
  try {
    const map = fakeMap();
    const { controller, overlay, unlocked } = switchingController(map);
    controller.revealWhenOpened();

    assert.ok(
      overlay.classes.has("closed"),
      "nothing reveals before the map is open",
    );
    vi.advanceTimersByTime(REVEAL_CAP_MS - 1);
    assert.ok(overlay.classes.has("closed"), "the cap has not fired yet");

    map.fire(MAP_OPENED_EVENT);
    assert.ok(
      overlay.classes.has("opening"),
      "the tiles flip open on the map's signal",
    );

    vi.advanceTimersByTime(REVEAL_CAP_MS * 2);
    assert.ok(overlay.removed, "the cover is gone once the flip is done");
    assert.deepEqual(unlocked, [false], "the mode buttons come back");
  } finally {
    vi.useRealTimers();
  }
});

test("the cap clears the cover when the map never opens", () => {
  vi.useFakeTimers();
  try {
    const map = fakeMap();
    const { controller, overlay, unlocked } = switchingController(map);
    controller.revealWhenOpened();

    vi.advanceTimersByTime(REVEAL_CAP_MS - 1);
    assert.ok(
      overlay.classes.has("closed"),
      "the cover holds for the whole cap",
    );
    vi.advanceTimersByTime(1);
    assert.ok(overlay.classes.has("opening"), "the cap opens the cover anyway");

    map.fire(MAP_OPENED_EVENT);
    vi.advanceTimersByTime(60_000);
    assert.ok(overlay.removed, "a late signal changes nothing");
    assert.deepEqual(unlocked, [false], "one reveal, one unlock");
  } finally {
    vi.useRealTimers();
  }
});

test("a map that opened before the switch connected reveals at once", () => {
  const map = fakeMap({ opened: true });
  const { controller, overlay } = switchingController(map);
  controller.revealWhenOpened();
  assert.ok(
    overlay.classes.has("opening"),
    "an already opened map (a restored page) reveals straight away",
  );
  assert.equal(map.listener(MAP_OPENED_EVENT), null, "no listener to miss");
});

test("with no map to wait on, the cover reveals anyway", () => {
  const { controller, overlay } = switchingController(null);
  controller.revealWhenOpened();
  assert.ok(overlay.classes.has("opening"), "the cover never traps the page");
});

test("a disconnect before the map opens leaves no timer or listener behind", () => {
  globalThis.window ??= {};
  globalThis.window.addEventListener ??= () => {};
  globalThis.window.removeEventListener ??= () => {};
  vi.useFakeTimers();
  try {
    const map = fakeMap();
    const { controller, overlay } = switchingController(map);
    controller.revealWhenOpened();
    controller.disconnect();

    vi.advanceTimersByTime(60_000);
    assert.ok(
      overlay.classes.has("closed"),
      "no timer reveals after the controller is gone",
    );
    assert.equal(
      map.listener(MAP_OPENED_EVENT),
      null,
      "no listener is left behind",
    );
  } finally {
    vi.useRealTimers();
  }
});

test("the switch goes to the form's GET with the pressed button", () => {
  globalThis.window ??= {};
  const saved = globalThis.window.location;
  globalThis.window.location = {
    href: "http://x.test/map/hormuz?view=2d",
    pathname: "/map/hormuz",
  };
  const savedFormData = globalThis.FormData;
  globalThis.FormData = class {
    constructor() {
      this.entries = [
        ["v", "abc"],
        ["switch", "1"],
      ];
    }
    set(k, v) {
      this.entries.push([k, v]);
    }
    [Symbol.iterator]() {
      return this.entries[Symbol.iterator]();
    }
  };
  try {
    const form = { getAttribute: () => "/map/hormuz" };
    const url = new URL(switchUrl(form, { name: "view", value: "3d" }));
    assert.equal(url.pathname, "/map/hormuz");
    assert.equal(url.searchParams.get("view"), "3d");
    assert.equal(url.searchParams.get("switch"), "1");
    assert.equal(url.searchParams.get("v"), "abc", "the stream rides along");
  } finally {
    globalThis.window.location = saved;
    globalThis.FormData = savedFormData;
  }
});
