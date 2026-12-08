import { afterEach, describe, expect, it, vi } from "vitest";
import { EMBED_VIEW, EmbedViewGoal } from "./embed-view-goal";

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

function openEmbed(
  embed: string,
  storage: unknown,
  site: string | null = SITE,
) {
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", {
    sendBeacon: (...args: unknown[]) => {
      beacons.push(args);
      return true;
    },
  });
  vi.stubGlobal("sessionStorage", storage);
  EmbedViewGoal({ embed, site });
}

const BEACON = (key: string) => [
  "/a/event",
  JSON.stringify({
    site: SITE,
    goal: "embed_view",
    properties: { key },
  }),
];

describe("the embed_view goal", () => {
  afterEach(() => {
    beacons.length = 0;
    vi.unstubAllGlobals();
  });

  it("is named embed_view", () => {
    expect(EMBED_VIEW).toBe("embed_view");
  });

  it("fires once with the map's key when the embed opens", () => {
    openEmbed("hormuz", tabStorage());
    expect(beacons).toEqual([BEACON("hormuz")]);
  });

  it("fires once per visit, not again on a reload", () => {
    const tab = tabStorage();
    openEmbed("hormuz", tab);
    openEmbed("hormuz", tab);
    openEmbed("hormuz", tab);
    expect(beacons).toEqual([BEACON("hormuz")]);
  });

  it("counts each embed in the visit, so a map and the clock are told apart", () => {
    const tab = tabStorage();
    openEmbed("hormuz", tab);
    openEmbed("ukraine", tab);
    openEmbed("clock", tab);
    expect(beacons).toEqual([
      BEACON("hormuz"),
      BEACON("ukraine"),
      BEACON("clock"),
    ]);
  });

  it("marks the tab under our own key, one per embed", () => {
    const tab = tabStorage();
    openEmbed("hormuz", tab);
    openEmbed("clock", tab);
    expect(tab.keys()).toEqual([
      "situation_embed_view_hormuz",
      "situation_embed_view_clock",
    ]);
  });

  it("sends nothing to our counter off the production deploy", () => {
    openEmbed("hormuz", tabStorage(), null);
    expect(beacons).toEqual([]);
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
    openEmbed("clock", blocked);
    expect(beacons).toEqual([BEACON("clock")]);
  });
});
