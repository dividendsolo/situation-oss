import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GOAL_EVENT_PATH,
  GOAL_NAMES,
  goalBody,
  goalReporterSnippet,
  sendGoal,
} from "./goals";

const SITE = "situation.dividendsolo.com";

const beacons: unknown[][] = [];

function tab(site: string | null) {
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", {
    sendBeacon: (...args: unknown[]) => {
      beacons.push(args);
      return true;
    },
  });
  return site;
}

describe("the goal body", () => {
  it("is what our collector reads: the site, the goal, its properties", () => {
    expect(goalBody(SITE, "share_open", { id: "7" })).toBe(
      JSON.stringify({
        site: SITE,
        goal: "share_open",
        properties: { id: "7" },
      }),
    );
  });

  it("posts to the site's own /a/event, so the collector reads the visitor", () => {
    expect(GOAL_EVENT_PATH).toBe("/a/event");
  });
});

describe("the goal allow-list", () => {
  const doc = readFileSync(
    join(import.meta.dirname, "../../../docs/goals.md"),
    "utf8",
  );
  const documented = [...doc.matchAll(/^\| `([a-z_-]+)`/gm)].map(
    (match) => match[1],
  );

  it("names exactly the goals docs/goals.md lists, so a name cannot drift", () => {
    expect([...GOAL_NAMES].sort()).toEqual([...documented].sort());
  });

  it("names every goal once", () => {
    expect(new Set(GOAL_NAMES).size).toBe(GOAL_NAMES.length);
  });
});

describe("a goal", () => {
  afterEach(() => {
    beacons.length = 0;
    vi.unstubAllGlobals();
  });

  it("goes to our counter, with its properties", () => {
    sendGoal("share_open", tab(SITE), { id: "7" });

    expect(beacons).toEqual([
      [GOAL_EVENT_PATH, goalBody(SITE, "share_open", { id: "7" })],
    ]);
  });

  it("carries no properties when it has none", () => {
    sendGoal("free_trial", tab(SITE));

    expect(beacons).toEqual([
      [GOAL_EVENT_PATH, goalBody(SITE, "free_trial", {})],
    ]);
  });

  it("sends nothing to our counter off the production deploy", () => {
    sendGoal("free_trial", tab(null));

    expect(beacons).toEqual([]);
  });

  it("throws nothing when there is no tracker and no beacon", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {});

    expect(() => sendGoal("free_trial", SITE)).not.toThrow();
    expect(beacons).toEqual([]);
  });

  it("throws nothing when the collector is blocked", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", {
      sendBeacon: () => {
        throw new Error("blocked by an extension");
      },
    });

    expect(() => sendGoal("free_trial", SITE)).not.toThrow();
  });
});

function runReporter(
  site: string | null,
  goal: string,
  properties?: unknown,
): unknown[][] {
  const sent: unknown[][] = [];
  const window: Record<string, unknown> = {};
  runInNewContext(goalReporterSnippet(site), {
    window,
    navigator: {
      sendBeacon: (...args: unknown[]) => {
        sent.push(args);
        return true;
      },
    },
  });
  (
    window as unknown as {
      situationGoal: (name: string, props?: unknown) => void;
    }
  ).situationGoal(goal, properties);
  return sent;
}

describe("the goal snippet in the head", () => {
  it("posts the goal to our counter", () => {
    expect(runReporter(SITE, "share_open", { id: "7" })).toEqual([
      [GOAL_EVENT_PATH, goalBody(SITE, "share_open", { id: "7" })],
    ]);
  });

  it("posts the same body a goal without properties posts", () => {
    expect(runReporter(SITE, "newsletter")).toEqual([
      [GOAL_EVENT_PATH, goalBody(SITE, "newsletter", {})],
    ]);
  });

  it("posts nothing off the production deploy", () => {
    expect(runReporter(null, "newsletter")).toEqual([]);
  });

  it("throws nothing when the collector is blocked", () => {
    const window: Record<string, unknown> = {};
    runInNewContext(goalReporterSnippet(SITE), {
      window,
      navigator: {
        sendBeacon: () => {
          throw new Error("blocked by an extension");
        },
      },
    });

    expect(() =>
      (
        window as unknown as { situationGoal: (name: string) => void }
      ).situationGoal("newsletter"),
    ).not.toThrow();
  });
});
