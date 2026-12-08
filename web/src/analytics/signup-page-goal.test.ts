import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGNUP_PAGE, SignupPageGoal } from "./signup-page-goal";

vi.mock("react", () => ({
  useEffect: (run: () => (() => void) | undefined) => {
    run();
  },
}));

const beacons: unknown[][] = [];
const SITE = "situation.dividendsolo.com";

function tabStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    keys: () => [...items.keys()],
  };
}

function openPage(storage: unknown, site: string | null = SITE) {
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", {
    sendBeacon: (...args: unknown[]) => {
      beacons.push(args);
      return true;
    },
  });
  vi.stubGlobal("sessionStorage", storage);
  SignupPageGoal({ site });
}

const BEACON = [
  "/a/event",
  JSON.stringify({
    site: SITE,
    goal: "signup_page",
    properties: {},
  }),
];

describe("the signup_page goal", () => {
  afterEach(() => {
    beacons.length = 0;
    vi.unstubAllGlobals();
  });

  it("is named signup_page", () => {
    expect(SIGNUP_PAGE).toBe("signup_page");
  });

  it("fires once when /session/new opens", () => {
    openPage(tabStorage());
    expect(beacons).toEqual([BEACON]);
  });

  it("fires once per visit, not again on a reload or the sent step", () => {
    const tab = tabStorage();
    openPage(tab);
    openPage(tab);
    openPage(tab);
    expect(beacons).toEqual([BEACON]);
  });

  it("sends the goal to our own counter through the site's /a rewrite", () => {
    openPage(tabStorage());
    expect(beacons).toEqual([BEACON]);
  });

  it("marks the tab under our own key, so DataFast's is never read", () => {
    const tab = tabStorage();
    openPage(tab);
    expect(tab.keys()).toEqual(["situation_signup_page"]);
  });

  it("sends nothing to our counter off the production deploy", () => {
    openPage(tabStorage(), null);
    expect(beacons).toEqual([]);
  });

  it("fires again on a new visit", () => {
    openPage(tabStorage());
    openPage(tabStorage());
    expect(beacons).toEqual([BEACON, BEACON]);
  });

  it("still fires when the browser blocks the tab's storage", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    openPage(blocked);
    expect(beacons).toEqual([BEACON]);
  });
});
