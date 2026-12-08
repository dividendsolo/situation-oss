import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GOAL_EVENT_PATH, goalBody } from "./goals";
import {
  SCROLL_GOAL_ATTRIBUTE,
  ScrollGoals,
  watchScrollGoals,
} from "./scroll-goals";

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    run();
  },
}));

const SITE = "situation.dividendsolo.com";

const LANDING_VIEW = readFileSync(
  join(import.meta.dirname, "../app/landing/landing-view.tsx"),
  "utf8",
);

const GOALS = [...LANDING_VIEW.matchAll(/data-scroll-goal="([^"]+)"/g)].map(
  (match) => match[1],
);

const beacons: unknown[][] = [];
const watched: Array<{ goal: string }> = [];
let fire: ((entries: unknown[]) => void) | null = null;
let disconnected = 0;

function tabStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

function section(goal: string) {
  return {
    goal,
    getAttribute: (name: string) =>
      name === SCROLL_GOAL_ATTRIBUTE ? goal : null,
  };
}

function openPage(goals: string[]) {
  const sections = goals.map(section);
  fire = null;
  disconnected = 0;
  watched.length = 0;
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", {
    sendBeacon: (...args: unknown[]) => {
      beacons.push(args);
      return true;
    },
  });
  vi.stubGlobal("sessionStorage", tabStorage());
  vi.stubGlobal("document", { querySelectorAll: () => sections });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: unknown[]) => void) {
        fire = callback;
      }
      observe(element: { goal: string }) {
        watched.push(element);
      }
      disconnect() {
        disconnected += 1;
      }
    },
  );
  return sections;
}

function onScreen(target: unknown, ratio = 1) {
  return { target, isIntersecting: true, intersectionRatio: ratio };
}

const BEACON = (goal: string) => [GOAL_EVENT_PATH, goalBody(SITE, goal, {})];

describe("the scroll goals", () => {
  afterEach(() => {
    beacons.length = 0;
    vi.unstubAllGlobals();
  });

  it("are the landing page's own six, each one a name of its own", () => {
    expect(GOALS).toHaveLength(6);
    expect(new Set(GOALS).size).toBe(GOALS.length);
  });

  it.each(GOALS)("%s reaches our counter", (goal) => {
    const sections = openPage([goal]);
    watchScrollGoals(SITE);
    fire?.([onScreen(sections[0])]);

    expect(beacons).toEqual([BEACON(goal)]);
  });

  it("reports a goal once a visit, not again on the next scroll", () => {
    const sections = openPage(GOALS);
    watchScrollGoals(SITE);
    fire?.([onScreen(sections[0])]);
    fire?.([onScreen(sections[0])]);

    expect(beacons).toEqual([BEACON(GOALS[0] ?? "")]);
  });

  it("reports a section taller than the viewport, whose half can never be on screen", () => {
    const sections = openPage([GOALS[0] ?? ""]);
    watchScrollGoals(SITE);
    fire?.([onScreen(sections[0], 0.02)]);

    expect(beacons).toHaveLength(1);
  });

  it("reports nothing for a section that never came on screen", () => {
    const sections = openPage(GOALS);
    watchScrollGoals(SITE);
    fire?.([
      { target: sections[0], isIntersecting: false, intersectionRatio: 0 },
    ]);

    expect(beacons).toEqual([]);
  });

  it("reports nothing for an element with no goal name on it", () => {
    const sections = openPage([""]);
    watchScrollGoals(SITE);
    fire?.([onScreen(sections[0])]);

    expect(beacons).toEqual([]);
  });

  it("reports nothing off the production deploy, and watches nothing", () => {
    openPage(GOALS);
    const stop = watchScrollGoals(null);
    stop();

    expect(watched).toEqual([]);
    expect(beacons).toEqual([]);
  });

  it("stops watching when the page unmounts", () => {
    openPage(GOALS);
    watchScrollGoals(SITE)();

    expect(disconnected).toBe(1);
  });
});

describe("the observer on every page", () => {
  afterEach(() => {
    beacons.length = 0;
    vi.unstubAllGlobals();
  });

  it("watches every section the landing page tagged, and reports the goal", () => {
    const sections = openPage(GOALS);
    ScrollGoals({ site: SITE });

    expect(watched).toHaveLength(GOALS.length);
    fire?.([onScreen(sections[4])]);
    expect(beacons).toEqual([BEACON(GOALS[4] ?? "")]);
  });

  it("watches nothing off the production deploy", () => {
    openPage(GOALS);
    ScrollGoals({ site: null });

    expect(watched).toEqual([]);
  });
});
