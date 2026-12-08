import { describe, expect, it, vi } from "vitest";
import { GLOW_MS } from "./cycle";
import {
  glowTiming,
  latestOn,
  msOf,
  remainingMs,
  SIGNAL_CLASS,
  SIGNAL_FADE,
  sideFor,
  startRailSignal,
  targetTiming,
  visibleSlots,
} from "./rail";

const cssStyle = (order = "") => {
  const properties = new Map<string, string>();
  return {
    order,
    setProperty: (name: string, value: string) =>
      void properties.set(name, value),
    removeProperty: (name: string) => void properties.delete(name),
    getPropertyValue: (name: string) => properties.get(name) ?? "",
  };
};

class FakeElement {
  id = "";
  hidden = false;
  dataset: Record<string, string> = {};
  style = cssStyle();
  offsetLeft = 0;
  clientWidth = 1440;
  scrollLeft = 0;
  scrollWidth = 1440;
  found: Record<string, FakeElement[]> = {};
  rects = 0;
  private names = new Set<string>();
  private listeners = new Map<string, (event: unknown) => void>();

  get classList() {
    const names = this.names;
    return {
      add: (name: string) => void names.add(name),
      remove: (name: string) => void names.delete(name),
      contains: (name: string) => names.has(name),
      toggle: (name: string, on: boolean) => {
        if (on) names.add(name);
        else names.delete(name);
      },
    };
  }

  has(name: string) {
    return this.names.has(name);
  }

  addEventListener(type: string, fn: (event: unknown) => void) {
    this.listeners.set(type, fn);
  }

  getBoundingClientRect() {
    this.rects += 1;
    return { top: 0, left: 0 };
  }

  querySelector(selector: string) {
    return this.found[selector]?.[0] ?? null;
  }

  querySelectorAll(selector: string) {
    return this.found[selector] ?? [];
  }

  fire(type: string, event: unknown) {
    this.listeners.get(type)?.(event);
  }
}

const element = (over: Partial<FakeElement> = {}) =>
  Object.assign(new FakeElement(), over);

const observers: Array<{
  callback: () => void;
  options?: MutationObserverInit;
}> = [];
class MutationObserverDouble {
  private entry: { callback: () => void; options?: MutationObserverInit } = {
    callback: () => {},
  };
  constructor(callback: () => void) {
    this.entry.callback = callback;
    observers.push(this.entry);
  }
  observe(_target: unknown, options?: MutationObserverInit) {
    this.entry.options = options;
  }
  disconnect() {}
}

const glowingRow = (fadeMs: number, delayMs: number) => {
  const row = element();
  row.classList.add("wire-new");
  row.style.setProperty("--glow-fade", `${fadeMs}ms`);
  row.style.setProperty("--glow-delay", `${delayMs}ms`);
  return row;
};

const WINDOW = 3;
const KEYS = ["hormuz", "ukraine", "plague", "us_debt", "weather"];

const deskRig = (offset = 0, saved: string[] = KEYS) => {
  const keys = KEYS;
  const panels = keys.map((key) => {
    const slot = saved.indexOf(key);
    const panel = element({
      id: key,
      hidden: slot < offset || slot >= offset + WINDOW,
    });
    panel.style.order = String(slot);
    panel.found[".wire > li.wire-new"] = [];
    return panel;
  });
  const holders = keys.map((key) => element({ dataset: { wire: key } }));
  const grid = element();
  grid.found[".panel"] = panels;
  const dots = keys.map(() => element());
  const left = element();
  const right = element();
  const rail = element();
  rail.found[".desk-rail-dots > span"] = dots;
  rail.found[".desk-shift-left"] = [left];
  rail.found[".desk-shift-right"] = [right];
  const root = element();
  root.found["[data-desk-grid]"] = [grid];
  root.found["[data-desk-rail]"] = [rail];
  return { root, grid, panels, holders, dots, left, right };
};

const at = (key: string) => KEYS.indexOf(key);

const landed = (
  rig: ReturnType<typeof deskRig>,
  index: number,
  row: FakeElement,
) => {
  const holder = rig.holders[index] as FakeElement;
  holder.found[".wire > li.wire-new"] = [row];
  rig.root.fire("wire:landed", { target: holder });
};

const ended = (rig: ReturnType<typeof deskRig>, target: FakeElement) =>
  rig.root.fire("animationend", { animationName: SIGNAL_FADE, target });

const signals = (rig: ReturnType<typeof deskRig>) => ({
  left: rig.left.has(SIGNAL_CLASS),
  right: rig.right.has(SIGNAL_CLASS),
  dots: rig.dots.map((dot) => dot.has(SIGNAL_CLASS)),
});

const calm = {
  left: false,
  right: false,
  dots: [false, false, false, false, false],
};

const mutableClock = (start: number) => {
  const held = globalThis.MutationObserver;
  globalThis.MutationObserver =
    MutationObserverDouble as unknown as typeof MutationObserver;
  observers.length = 0;
  let now = start;
  const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
  return {
    set: (value: number) => {
      now = value;
    },
    stop: () => {
      spy.mockRestore();
      globalThis.MutationObserver = held;
    },
  };
};

const withClock = (fn: () => void) => {
  const clock = mutableClock(1_000_000);
  try {
    fn();
  } finally {
    clock.stop();
  }
};

describe("the rail signal's side", () => {
  it("an off-screen panel signals the chevron of its side, an on-screen one none", () => {
    expect(sideFor(3, [0, 1, 2])).toBe("right");
    expect(sideFor(4, [0, 1, 2])).toBe("right");
    expect(sideFor(1, [0, 1, 2])).toBeNull();
    expect(sideFor(0, [2, 3, 4])).toBe("left");
    expect(sideFor(0, [])).toBeNull();
  });

  it("the window is the shown panels, or the one panel in view on a phone", () => {
    const panels = [
      { id: "a", hidden: false, slot: 0 },
      { id: "b", hidden: false, slot: 1 },
    ];
    expect(visibleSlots(panels, { current: 0, scrolling: false })).toEqual([
      0, 1,
    ]);
    expect(visibleSlots(panels, { current: 1, scrolling: true })).toEqual([1]);
    expect(visibleSlots(panels, { current: null, scrolling: true })).toEqual(
      [],
    );
    expect(
      visibleSlots(
        [
          { id: "a", hidden: false, slot: 0 },
          { id: "b", hidden: true, slot: 1 },
        ],
        { current: 1, scrolling: true },
      ),
    ).toEqual([0]);
  });
});

describe("the rail signal's clock", () => {
  const row = (fade: string, delay: string) => ({
    style: {
      getPropertyValue: (name: string) =>
        name === "--glow-fade" ? fade : delay,
    },
  });

  it("reads the row's glow, never a clock of its own", () => {
    expect(glowTiming(row("60000ms", "0ms"))).toEqual({
      fadeMs: 60_000,
      delayMs: 0,
    });
    expect(remainingMs(glowTiming(row("60000ms", "-45000ms")))).toBe(15_000);
    expect(remainingMs(glowTiming(row("60000ms", "-60000ms")))).toBe(0);
  });

  it("falls back to GLOW_MS when the row carries no glow yet", () => {
    expect(glowTiming(row("", ""))).toEqual({ fadeMs: GLOW_MS, delayMs: 0 });
    expect(msOf(" 1200ms ")).toBe(1_200);
    expect(msOf("60s")).toBeNull();
  });

  it("gives a target the newest glow's remaining time, never a fresh minute", () => {
    const entry = {
      side: "right" as const,
      fadeMs: 60_000,
      delayMs: -0,
      endsAt: 1_015_000,
    };
    expect(targetTiming(entry, 1_000_000)).toEqual({
      fadeMs: 60_000,
      delayMs: -45_000,
    });
    expect(targetTiming(entry, 1_015_000)).toEqual({
      fadeMs: 60_000,
      delayMs: -60_000,
    });
    expect(remainingMs(targetTiming(entry, 1_000_000))).toBe(15_000);
  });

  it("the side runs on its newest glow", () => {
    const older = {
      side: "right" as const,
      fadeMs: 60_000,
      delayMs: -40_000,
      endsAt: 1_000,
    };
    const newer = {
      side: "right" as const,
      fadeMs: 60_000,
      delayMs: -0,
      endsAt: 5_000,
    };
    expect(latestOn([older, newer], "right")).toEqual(newer);
    expect(latestOn([older, newer], "left")).toBeUndefined();
  });
});

describe("the rail signal on the desk", () => {
  it("a new headline off screen to the right lights the right chevron and its dot", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 3, glowingRow(60_000, -0));
        expect(signals(rig)).toEqual({
          left: false,
          right: true,
          dots: [false, false, false, true, false],
        });
        expect(rig.right.style.getPropertyValue("--glow-fade")).toBe("60000ms");
        expect(rig.right.style.getPropertyValue("--glow-delay")).toBe("0ms");
        expect(rig.dots[3]?.style.getPropertyValue("--glow-delay")).toBe("0ms");
        expect(rig.panels[3]?.style.order).toBe("3");
      } finally {
        stop();
      }
    });
  });

  it("a new headline off screen to the left lights the left chevron and its dot", () => {
    withClock(() => {
      const rig = deskRig(1);
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 0, glowingRow(60_000, -0));
        expect(signals(rig)).toEqual({
          left: true,
          right: false,
          dots: [true, false, false, false, false],
        });
      } finally {
        stop();
      }
    });
  });

  it("a headline in a panel on screen leaves the rail untouched", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 0, glowingRow(60_000, -0));
        landed(rig, 1, glowingRow(60_000, -0));
        expect(signals(rig)).toEqual(calm);
      } finally {
        stop();
      }
    });
  });

  it("carries the headline's own glow, not a fresh minute", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 4, glowingRow(60_000, -45_000));
        expect(rig.right.style.getPropertyValue("--glow-delay")).toBe(
          "-45000ms",
        );
        expect(rig.dots[4]?.style.getPropertyValue("--glow-delay")).toBe(
          "-45000ms",
        );
      } finally {
        stop();
      }
    });
  });

  it("clears at once when the panel comes into view, and leaves its own glow running", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 3, glowingRow(60_000, -0));
        expect(signals(rig).right).toBe(true);

        (rig.panels[3] as FakeElement).hidden = false;
        for (const observer of observers) observer.callback();

        expect(signals(rig)).toEqual(calm);
        expect(
          rig.holders[3]?.querySelector(".wire > li.wire-new"),
        ).not.toBeNull();
      } finally {
        stop();
      }
    });
  });

  it("calms when the headline's glow ends, with no click", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 3, glowingRow(60_000, -0));
        expect(signals(rig).right).toBe(true);

        rig.root.fire("animationend", {
          animationName: SIGNAL_FADE,
          target: rig.right,
        });
        expect(signals(rig)).toEqual(calm);
      } finally {
        stop();
      }
    });
  });

  it("a glow that has run out on its own is dropped by the next landing", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 3, glowingRow(60_000, -0));
        expect(signals(rig).right).toBe(true);

        const holder = rig.holders[3] as FakeElement;
        holder.found[".wire > li.wire-new"] = [];
        rig.root.fire("wire:landed", { target: holder });
        expect(signals(rig)).toEqual(calm);
      } finally {
        stop();
      }
    });
  });

  it("lights the dot of the situation's slot once the panels were dragged into another order", () => {
    withClock(() => {
      const rig = deskRig(0, [
        "weather",
        "hormuz",
        "ukraine",
        "plague",
        "us_debt",
      ]);
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, at("us_debt"), glowingRow(60_000, -0));
        expect(signals(rig)).toEqual({
          left: false,
          right: true,
          dots: [false, false, false, false, true],
        });
        expect(rig.dots[4]?.style.getPropertyValue("--glow-delay")).toBe("0ms");
        expect(rig.dots[at("us_debt")]?.has(SIGNAL_CLASS)).toBe(false);
      } finally {
        stop();
      }
    });
  });

  it("follows a panel dragged off the other side, and watches the order for it", () => {
    withClock(() => {
      const rig = deskRig(1);
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, at("weather"), glowingRow(60_000, -0));
        expect(signals(rig)).toEqual({
          left: false,
          right: true,
          dots: [false, false, false, false, true],
        });

        const moved = rig.panels[at("weather")] as FakeElement;
        const other = rig.panels[at("hormuz")] as FakeElement;
        moved.style.order = "0";
        other.style.order = "4";
        for (const observer of observers) observer.callback();

        expect(signals(rig)).toEqual({
          left: true,
          right: false,
          dots: [true, false, false, false, false],
        });
        expect(
          observers.some((observer) =>
            observer.options?.attributeFilter?.includes("style"),
          ),
        ).toBe(true);
      } finally {
        stop();
      }
    });
  });

  it("leaves a running arrow alone when the desk repaints", () => {
    withClock(() => {
      const rig = deskRig();
      const stop = startRailSignal(rig.root as unknown as HTMLElement);
      try {
        landed(rig, 3, glowingRow(60_000, -0));
        const started = rig.right.rects;

        for (const observer of observers) observer.callback();

        expect(signals(rig).right).toBe(true);
        expect(rig.right.rects).toBe(started);
      } finally {
        stop();
      }
    });
  });

  it("starts the signal again, on its own glow, when a further headline lands on that side", () => {
    const clock = mutableClock(1_000_000);
    const rig = deskRig();
    const stop = startRailSignal(rig.root as unknown as HTMLElement);
    try {
      landed(rig, 3, glowingRow(60_000, -0));
      const first = rig.right.rects;

      clock.set(1_030_000);
      landed(rig, 4, glowingRow(60_000, -0));

      expect(rig.right.rects).toBeGreaterThan(first);
      expect(rig.right.style.getPropertyValue("--glow-fade")).toBe("60000ms");
      expect(rig.right.style.getPropertyValue("--glow-delay")).toBe("0ms");
      expect(signals(rig)).toEqual({
        left: false,
        right: true,
        dots: [false, false, false, true, true],
      });
    } finally {
      stop();
      clock.stop();
    }
  });

  it("runs the arrow to the newest glow of its side, and calms with that one", () => {
    const clock = mutableClock(1_000_000);
    const rig = deskRig();
    const stop = startRailSignal(rig.root as unknown as HTMLElement);
    try {
      landed(rig, 3, glowingRow(60_000, -0));
      clock.set(1_030_000);
      landed(rig, 4, glowingRow(60_000, -0));
      const newer = rig.right.rects;

      clock.set(1_060_000);
      ended(rig, rig.dots[3] as FakeElement);

      expect(signals(rig)).toEqual({
        left: false,
        right: true,
        dots: [false, false, false, false, true],
      });
      expect(rig.right.rects).toBe(newer);

      clock.set(1_090_000);
      ended(rig, rig.right);

      expect(signals(rig)).toEqual(calm);
    } finally {
      stop();
      clock.stop();
    }
  });
});
