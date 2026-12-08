import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DeskLine } from "@/desk/lines";
import { lockbox } from "@/desk/render";
import {
  GET_IT_LIVE,
  GET_IT_LIVE_ATTRIBUTE,
  GET_IT_LIVE_PLACES,
  GetItLiveGoal,
} from "./get-it-live-goal";
import { GOAL_EVENT_PATH, goalBody } from "./goals";

const harness = vi.hoisted(() => ({ cleanups: [] as Array<() => void> }));

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    const stop = run();
    if (typeof stop === "function") harness.cleanups.push(stop);
  },
}));

const SITE = "situation.dividendsolo.com";
const MARK = `[${GET_IT_LIVE_ATTRIBUTE}]`;

const beacons: unknown[][] = [];
let listeners: Array<(event: unknown) => void> = [];

type FakeEvent = {
  target: { closest: (selector: string) => unknown };
  defaultPrevented: boolean;
  preventDefault: () => void;
};

function openPage(site: string | null = SITE) {
  listeners = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", {
    sendBeacon: (...args: unknown[]) => {
      beacons.push(args);
      return true;
    },
  });
  vi.stubGlobal("document", {
    addEventListener: (type: string, run: (event: unknown) => void) => {
      if (type === "click") listeners.push(run);
    },
    removeEventListener: (_type: string, run: (event: unknown) => void) => {
      listeners = listeners.filter((one) => one !== run);
    },
  });
  GetItLiveGoal({ site });
}

function clickOn(place: string | null) {
  const link =
    place === null
      ? null
      : {
          getAttribute: (name: string) =>
            name === GET_IT_LIVE_ATTRIBUTE ? place : null,
        };
  const event: FakeEvent = {
    target: {
      closest: (selector: string) => (selector === MARK ? link : null),
    },
    defaultPrevented: false,
    preventDefault: () => {
      event.defaultPrevented = true;
    },
  };
  for (const listener of [...listeners]) listener(event);
  return event.defaultPrevented;
}

const beacon = (place: string) => [
  GOAL_EVENT_PATH,
  goalBody(SITE, GET_IT_LIVE, { place }),
];

describe("the get_it_live goal", () => {
  afterEach(() => {
    beacons.length = 0;
    listeners = [];
    harness.cleanups.length = 0;
    vi.unstubAllGlobals();
  });

  it("is named get_it_live", () => {
    expect(GET_IT_LIVE).toBe("get_it_live");
  });

  it.each(GET_IT_LIVE_PLACES)(
    "counts a click on the %s link, with the place it sits in",
    (place) => {
      openPage();
      clickOn(place);

      expect(beacons).toEqual([beacon(place)]);
    },
  );

  it("counts nothing for a click that misses every Get it live link", () => {
    openPage();
    clickOn(null);

    expect(beacons).toEqual([]);
  });

  it("counts nothing for a place the goal does not know", () => {
    openPage();
    clickOn("map-cta");

    expect(beacons).toEqual([]);
  });

  it("leaves the click alone, so the link still opens what it promises", () => {
    openPage();

    expect(clickOn("desk-bar")).toBe(false);
  });

  it("stops listening when the page leaves", () => {
    openPage();
    for (const stop of harness.cleanups) stop();

    expect(listeners).toEqual([]);
    expect(clickOn("desk-bar")).toBe(false);
    expect(beacons).toEqual([]);
  });

  it("sends nothing off the production deploy", () => {
    openPage(null);
    clickOn("desk-bar");

    expect(listeners).toEqual([]);
    expect(beacons).toEqual([]);
  });
});

const LOCKED = {
  id: 2,
  url: "https://x.test/locked",
  title: "Secret",
  source: "@PressTV",
  postedAt: new Date("2026-10-12T11:40:00Z"),
  editedAt: null,
  fresh: true,
  sounds: [],
  replay: null,
  mediaType: null,
  mediaUrl: null,
  quoteAuthor: null,
  quoteText: null,
} satisfies DeskLine;

describe("the locked rows the desk serves", () => {
  it("carry the place a click came from", () => {
    const html = lockbox([LOCKED], {
      live: false,
      ask: "start_free_week",
      now: new Date("2026-10-12T12:00:00Z"),
    });
    const tag = new RegExp(
      `<a class="desk-locked-row"[^>]*${GET_IT_LIVE_ATTRIBUTE}="([^"]+)"`,
    ).exec(html);

    expect(tag?.[1]).toBe("locked-row");
  });
});

const APP = join(import.meta.dirname, "..");

function appFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (path.includes("/mail/") || /\.test\./.test(path)) return [];
    if (statSync(path).isDirectory()) return appFiles(path);
    return /\.tsx?$/.test(path) ? [path] : [];
  });
}

describe("every Get it live link in the app", () => {
  it("carries one of the places the goal knows, and every place is on one of them", () => {
    const found: string[] = [];
    for (const path of appFiles(APP)) {
      const source = readFileSync(path, "utf8");
      const labels = [...source.matchAll(/GET IT LIVE|Get it live/g)].length;
      if (labels === 0) continue;
      const places = [...source.matchAll(/data-get-it-live="([^"]+)"/g)].map(
        (match) => match[1] ?? "",
      );
      expect(
        places,
        `${relative(APP, path)} carries ${labels} label(s)`,
      ).toHaveLength(labels);
      found.push(...places);
    }

    expect(new Set(found)).toEqual(new Set(GET_IT_LIVE_PLACES));
  });
});
