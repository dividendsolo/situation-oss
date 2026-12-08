import assert from "node:assert/strict";
import { test, vi } from "vitest";

vi.mock("@hotwired/stimulus", () => ({ Controller: class {} }));

import MapController from "./map-controller";

const el = () => ({
  className: "",
  style: { setProperty() {} },
  innerHTML: "",
  classList: { add() {}, toggle() {} },
});

function rig() {
  const controller = new MapController();
  controller.reduceMotion = false;
  const markers = [];
  globalThis.maplibregl = {
    Marker: class {
      constructor(opts) {
        this.opts = opts;
        markers.push(this);
      }
      setLngLat(at) {
        this.at = at;
        return this;
      }
      addTo() {
        return this;
      }
      remove() {
        this.removed = true;
      }
    },
  };
  globalThis.document = { createElement: () => el() };
  controller.map = {
    project: (at) => ({ x: at[0] * 100, y: at[1] * 100 }),
    unproject: (arr) => ({ toArray: () => [arr[0] / 100, arr[1] / 100] }),
  };
  controller.arcsTarget = { textContent: "[]" };
  controller.landedTarget = { textContent: "[]" };
  controller.hitsTarget = { textContent: "[]" };
  return { controller, markers };
}

test("a cluster arrival scatters 8 to 12 small flashes, wider than the boom", () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const real = Math.random;
    Math.random = () => 0.99;
    try {
      const { controller, markers } = rig();
      controller.scatter([10, 20]);
      vi.advanceTimersByTime(2500);
      vi.advanceTimersByTime(2500);
      assert.ok(
        markers.length >= 8 && markers.length <= 12,
        `scatter drew ${markers.length} flashes`,
      );
      const p = controller.map.project([10, 20]);
      const offs = markers.slice(1).map((m) => {
        const [x, y] = m.at;
        return Math.max(Math.abs(x * 100 - p.x), Math.abs(y * 100 - p.y));
      });
      assert.ok(
        offs.some((d) => d > 44),
        "the spread passes the boom's 44 pixels",
      );
      markers.forEach(
        (m) => void assert.ok(m.removed, "every flash is removed"),
      );
    } finally {
      Math.random = real;
    }
  } finally {
    vi.useRealTimers();
  }
});

test("reduce motion suppresses the scatter", () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const { controller, markers } = rig();
    controller.reduceMotion = true;
    controller.scatter([10, 20]);
    vi.advanceTimersByTime(4000);
    assert.equal(markers.length, 0);
  } finally {
    vi.useRealTimers();
  }
});

test("a cluster arc's explosion lands a scatter, not the single boom", () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const { controller, markers } = rig();
    controller.arcsTarget = {
      textContent: JSON.stringify([
        {
          id: 7,
          cluster: true,
          from: [0, 0],
          to: [10, 20],
          at: 0,
          speed: 3000,
          start: 0,
          target: "Jordan",
          kind: "missile",
          count: 1,
          salvo: false,
        },
      ]),
    };
    controller.boomFor(7);
    vi.advanceTimersByTime(4000);
    assert.ok(
      markers.length >= 8,
      `a cluster line scatters ${markers.length} flashes, not the 2 to 5 boom`,
    );
  } finally {
    vi.useRealTimers();
  }
});

test("a plain missile line still draws the single boom", () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const { controller, markers } = rig();
    controller.hitsTarget = {
      textContent: JSON.stringify([
        { id: 3, cluster: false, lng: 10, lat: 20 },
      ]),
    };
    controller.boomFor(3);
    vi.advanceTimersByTime(4000);
    assert.ok(
      markers.length >= 2 && markers.length <= 5,
      `a plain hit booms ${markers.length} flashes`,
    );
  } finally {
    vi.useRealTimers();
  }
});

test("a cluster arc draws one flyer, not a salvo of three", () => {
  const { controller } = rig();
  const arc = { id: 7, cluster: true, count: 1, salvo: false, kind: "missile" };
  const one = controller.formation([0, 0], 90, arc);
  assert.equal(one.length, 1, "a cluster carrier is one flyer");
  const salvo = controller.formation([0, 0], 90, {
    id: 8,
    count: null,
    salvo: true,
    kind: "missile",
  });
  assert.equal(salvo.length, 3, "a missile salvo is still three");
});

test("the live flight scatters once when the carrier reaches the target", () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const { controller, markers } = rig();
    const flying = (minutesAgo) => {
      const departsAt = (Date.now() - minutesAgo * 60000) / 1000;
      return {
        id: 7,
        cluster: true,
        from: [0, 0],
        to: [10, 20],
        at: Math.round(departsAt),
        departsAt,
        landsAt: departsAt + 30 * 60,
        start: 0,
        target: "Jordan",
        kind: "missile",
        count: 1,
        salvo: false,
      };
    };
    controller.arcsTarget = {
      textContent: JSON.stringify([flying(20)]),
    };
    controller.flyersGeojson();
    assert.equal(markers.length, 0, "mid-flight: nothing yet");
    controller.arcsTarget = {
      textContent: JSON.stringify([flying(40)]),
    };
    controller.flyersGeojson();
    vi.advanceTimersByTime(4000);
    assert.ok(markers.length >= 8, "the landing scatters");
    const before = markers.length;
    controller.flyersGeojson();
    vi.advanceTimersByTime(4000);
    assert.equal(
      markers.length,
      before,
      "the same line does not scatter again",
    );
  } finally {
    vi.useRealTimers();
  }
});
