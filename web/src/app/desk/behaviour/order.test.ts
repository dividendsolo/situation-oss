import { afterEach, describe, expect, it, vi } from "vitest";
import { startOrder } from "./order";

const KEYS = ["hormuz", "ukraine", "plague", "us_debt", "weather"];
const PANEL_WIDTH = 390;
const TOKEN_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
const TOKEN_MOVE = "cubic-bezier(0.77, 0, 0.175, 1)";
const TOKENS: Record<string, string> = {
  "--ease-out": TOKEN_EASE,
  "--ease-in-out": TOKEN_MOVE,
};

type Media = { matches: boolean; addEventListener: () => void };

type FakeAnimation = { cancel: ReturnType<typeof vi.fn> };

type FakeElement = {
  id: string;
  hidden: boolean;
  disabled: boolean;
  offsetLeft: number;
  style: { order: string };
  classList: {
    toggle: (name: string, on: boolean) => void;
    add: (name: string) => void;
    remove: (name: string) => void;
    contains: (name: string) => boolean;
  };
  found: Record<string, FakeElement[]>;
  listeners: Map<string, (event: unknown) => void>;
  scrollTo: ReturnType<typeof vi.fn>;
  animate: ReturnType<typeof vi.fn>;
  getAnimations: () => FakeAnimation[];
  addEventListener: (type: string, fn: (event: unknown) => void) => void;
  querySelector: (selector: string) => FakeElement | null;
  querySelectorAll: (selector: string) => FakeElement[];
  getBoundingClientRect: () => { left: number; top: number; width: number };
  fire: (type: string, event?: unknown) => void;
};

const classList = (names: string[] = []) => {
  const held = new Set(names);
  return {
    add: (name: string) => {
      held.add(name);
    },
    remove: (name: string) => {
      held.delete(name);
    },
    toggle: (name: string, on: boolean) => {
      if (on) held.add(name);
      else held.delete(name);
    },
    contains: (name: string) => held.has(name),
  };
};

const element = (over: Partial<FakeElement> = {}) =>
  ({
    id: "",
    hidden: false,
    disabled: false,
    offsetLeft: 0,
    style: { order: "" },
    classList: classList(),
    found: {},
    listeners: new Map(),
    scrollTo: vi.fn(),
    animate: vi.fn(),
    getAnimations: () => [],
    addEventListener(
      this: FakeElement,
      type: string,
      fn: (event: unknown) => void,
    ) {
      this.listeners.set(type, fn);
    },
    querySelector(this: FakeElement, selector: string) {
      return this.found[selector]?.[0] ?? null;
    },
    querySelectorAll(this: FakeElement, selector: string) {
      return this.found[selector] ?? [];
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0 }),
    fire(this: FakeElement, type: string, event?: unknown) {
      this.listeners.get(type)?.(event);
    },
    ...over,
  }) as FakeElement;

const deskRig = () => {
  const heads: FakeElement[] = [];
  const panels = KEYS.map((key, index) => {
    const panel = element({
      id: key,
      offsetLeft: index * PANEL_WIDTH,
      style: { order: String(index) },
    });
    const head = element();
    heads.push(head);
    panel.found[".panel-head"] = [head];
    return panel;
  });
  for (const panel of panels) {
    panel.getBoundingClientRect = () => {
      if (panel.hidden) return { left: 0, top: 0, width: 0 };
      const before = panels.filter(
        (other) =>
          !other.hidden &&
          Number(other.style.order) < Number(panel.style.order),
      ).length;
      return { left: before * PANEL_WIDTH, top: 0, width: PANEL_WIDTH };
    };
  }
  const grid = element();
  grid.found[".panel"] = panels;
  const left = element();
  const right = element();
  const rail = element();
  rail.found[".desk-rail-dots > span"] = KEYS.map(() => element());
  rail.found[".desk-shift-left"] = [left];
  rail.found[".desk-shift-right"] = [right];
  const root = element({ classList: classList(["desk", "order-pending"]) });
  root.found["[data-desk-grid]"] = [grid];
  root.found["[data-desk-rail]"] = [rail];
  return { root, grid, panels, left, right, heads };
};

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

const openDesk = (reduceMotion: boolean, desktop = false) => {
  const media = (query: string): Media => ({
    matches: query.startsWith("(prefers-reduced-motion")
      ? reduceMotion
      : desktop && query === "(min-width: 1101px)",
    addEventListener: () => {},
  });
  const store = new Map<string, string>();
  hold("window", { matchMedia: media, requestAnimationFrame: () => 0 });
  hold("matchMedia", media);
  hold("requestAnimationFrame", () => 0);
  hold("getComputedStyle", () => ({
    getPropertyValue: (name: string) => TOKENS[name] ?? "",
  }));
  hold("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  });
  const rig = deskRig();
  const stop = startOrder(rig.root as unknown as HTMLElement);
  return { ...rig, stop };
};

afterEach(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const [key, value] of saved) globals[key] = value;
  saved.clear();
});

describe("the desk rail on a phone", () => {
  it("jumps each panel into place when the reader asked for reduced motion", () => {
    const rig = openDesk(true);
    try {
      rig.right.fire("click");
      expect(rig.grid.scrollTo).toHaveBeenCalledWith({
        left: 2 * PANEL_WIDTH,
        behavior: "auto",
      });
      rig.left.fire("click");
      expect(rig.grid.scrollTo).toHaveBeenLastCalledWith({
        left: PANEL_WIDTH,
        behavior: "auto",
      });
    } finally {
      rig.stop();
    }
  });

  it("still glides a panel into place when the reader did not", () => {
    const rig = openDesk(false);
    try {
      rig.right.fire("click");
      expect(rig.grid.scrollTo).toHaveBeenCalledWith({
        left: 2 * PANEL_WIDTH,
        behavior: "smooth",
      });
    } finally {
      rig.stop();
    }
  });
});

describe("the desk rail on a desktop", () => {
  const slide = (dx: number) => [
    [{ transform: `translate(${dx}px, 0px)` }, { transform: "none" }],
    { duration: 250, easing: TOKEN_MOVE },
  ];

  it("slides the panels that stay one slot toward the arrow and fades the new one in", () => {
    const rig = openDesk(false, true);
    try {
      expect(rig.panels.map((panel) => panel.hidden)).toEqual([
        false,
        false,
        false,
        true,
        true,
      ]);
      rig.right.fire("click");
      expect(rig.panels.map((panel) => panel.hidden)).toEqual([
        true,
        false,
        false,
        false,
        true,
      ]);
      expect(rig.panels[0].animate).not.toHaveBeenCalled();
      expect(rig.panels[1].animate).toHaveBeenCalledWith(...slide(PANEL_WIDTH));
      expect(rig.panels[2].animate).toHaveBeenCalledWith(...slide(PANEL_WIDTH));
      expect(rig.panels[3].animate).toHaveBeenCalledWith(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 250, easing: TOKEN_EASE },
      );
      expect(rig.panels[4].animate).not.toHaveBeenCalled();
    } finally {
      rig.stop();
    }
  });

  it("slides the other way when the window shifts left", () => {
    const rig = openDesk(false, true);
    try {
      rig.right.fire("click");
      for (const panel of rig.panels) panel.animate.mockClear();
      rig.left.fire("click");
      expect(rig.panels[0].animate).toHaveBeenCalledWith(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 250, easing: TOKEN_EASE },
      );
      expect(rig.panels[1].animate).toHaveBeenCalledWith(
        ...slide(-PANEL_WIDTH),
      );
      expect(rig.panels[2].animate).toHaveBeenCalledWith(
        ...slide(-PANEL_WIDTH),
      );
      expect(rig.panels[3].animate).not.toHaveBeenCalled();
    } finally {
      rig.stop();
    }
  });

  it("only fades the visible panels when the reader asked for less motion", () => {
    const rig = openDesk(true, true);
    try {
      rig.right.fire("click");
      const fade = [
        [{ opacity: 0.4 }, { opacity: 1 }],
        { duration: 200, easing: TOKEN_EASE },
      ];
      expect(rig.panels[0].animate).not.toHaveBeenCalled();
      for (const index of [1, 2, 3]) {
        expect(rig.panels[index].animate).toHaveBeenCalledWith(...fade);
      }
      expect(rig.panels[4].animate).not.toHaveBeenCalled();
    } finally {
      rig.stop();
    }
  });
});

describe("the desk when a panel is dropped on another", () => {
  const drop = (
    rig: ReturnType<typeof openDesk>,
    from: number,
    onto: number,
  ) => {
    rig.heads[from].fire("dragstart", {});
    rig.panels[onto].fire("drop", { preventDefault: () => {} });
  };

  it("slides both panels from the slots they came from on the on-screen-movement curve", () => {
    const rig = openDesk(false);
    try {
      drop(rig, 0, 1);
      expect(rig.panels[0].style.order).toBe("1");
      expect(rig.panels[1].style.order).toBe("0");
      expect(rig.panels[0].animate).toHaveBeenCalledWith(
        [
          { transform: `translate(-${PANEL_WIDTH}px, 0px)` },
          { transform: "none" },
        ],
        { duration: 250, easing: TOKEN_MOVE },
      );
      expect(rig.panels[1].animate).toHaveBeenCalledWith(
        [
          { transform: `translate(${PANEL_WIDTH}px, 0px)` },
          { transform: "none" },
        ],
        { duration: 250, easing: TOKEN_MOVE },
      );
    } finally {
      rig.stop();
    }
  });

  it("fades both panels instead when the reader asked for less motion", () => {
    const rig = openDesk(true);
    try {
      drop(rig, 0, 1);
      const fade = [
        [{ opacity: 0.4 }, { opacity: 1 }],
        { duration: 200, easing: TOKEN_EASE },
      ];
      expect(rig.panels[0].animate).toHaveBeenCalledWith(...fade);
      expect(rig.panels[1].animate).toHaveBeenCalledWith(...fade);
    } finally {
      rig.stop();
    }
  });

  it("leaves a panel dropped nowhere in place", () => {
    const rig = openDesk(false);
    try {
      rig.heads[0].fire("dragstart", {});
      rig.panels[0].fire("drop", { preventDefault: () => {} });
      expect(rig.panels[0].animate).not.toHaveBeenCalled();
      expect(rig.panels[0].style.order).toBe("0");
    } finally {
      rig.stop();
    }
  });

  it("clears a flight already in progress, so the new one starts where the panels are", () => {
    const rig = openDesk(false);
    const inFlight: FakeAnimation[] = [{ cancel: vi.fn() }];
    try {
      rig.panels[0].getAnimations = () => inFlight;
      drop(rig, 0, 1);
      expect(inFlight[0].cancel).toHaveBeenCalled();
    } finally {
      rig.stop();
    }
  });
});

describe("the desk before its order script runs", () => {
  it("drops the pre-hydration hide once the panels are in their slots", () => {
    const rig = openDesk(false);
    try {
      expect(rig.root.classList.contains("order-pending")).toBe(false);
    } finally {
      rig.stop();
    }
  });
});
