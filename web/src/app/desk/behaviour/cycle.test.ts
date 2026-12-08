import { afterEach, describe, expect, it, vi } from "vitest";
import { refreshUrl, remainingSeconds, startCycle } from "./cycle";
import type { Roster, RosterChannel, RosterDiff } from "./roster";

const PANEL_SELECTOR = ".panel[data-roster]";

type CycleRefresh = {
  panels: Record<string, string>;
  rosters?: Record<string, Roster>;
  strip: string;
  reader?: string;
};

type FakePanel = {
  id: string;
  dataset: Record<string, string>;
  events: RosterDiff[];
  dispatchEvent: (event: Event) => boolean;
};

const channel = (key: string): RosterChannel => ({
  key,
  url: `https://www.youtube-nocookie.com/embed/${key}`,
  title: key,
  short: key.toUpperCase(),
});

const fakePanel = (id: string, roster: Roster): FakePanel => {
  const events: RosterDiff[] = [];
  return {
    id,
    dataset: { roster: JSON.stringify(roster) },
    events,
    dispatchEvent: (event) => {
      if (event.type === "situation:roster")
        events.push((event as CustomEvent<RosterDiff>).detail);
      return true;
    },
  };
};

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

const at = (time: string) => new Date(time).getTime();

const microtasks = async (rounds = 4) => {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
};

const openTab = (
  over: {
    panels?: FakePanel[];
    payloads?: CycleRefresh[];
    readerState?: string;
  } = {},
) => {
  const countdown = { textContent: "59", classList: { toggle: vi.fn() } };
  const intervals: Array<() => void> = [];
  const listeners = new Map<string, () => void>();
  const reloads = vi.fn();
  let refreshes = 0;
  const payloads = [...(over.payloads ?? [])];
  const root = {
    dataset: {} as Record<string, string>,
    querySelector: (selector: string) =>
      selector === "[data-desk-countdown]" ? countdown : null,
    querySelectorAll: (selector: string) =>
      selector === PANEL_SELECTOR ? (over.panels ?? []) : [],
  };
  if (over.readerState !== undefined) {
    root.dataset.readerState = over.readerState;
  }
  hold("window", {
    matchMedia: () => ({ matches: false }),
    setInterval: (fn: () => void) => {
      intervals.push(fn);
      return intervals.length;
    },
    clearInterval: () => {},
    setTimeout: (fn: () => void) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
    dispatchEvent: () => true,
    location: { reload: reloads },
  });
  hold("document", {
    hidden: false,
    readyState: "complete",
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
    removeEventListener: () => {},
    querySelectorAll: () => [],
  });
  const stop = startCycle(root as unknown as HTMLElement, {
    fetchRefresh: async () => {
      refreshes += 1;
      return payloads.shift() ?? { panels: {}, strip: "" };
    },
  });
  return {
    countdown,
    tick: () => intervals[0]?.(),
    refreshes: () => refreshes,
    reloads,
    stop,
  };
};

afterEach(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const [key, value] of saved) globals[key] = value;
  saved.clear();
  vi.useRealTimers();
});

describe("the wall-clock countdown", () => {
  it("reads the seconds left in the current minute", () => {
    expect(remainingSeconds(at("2026-10-14T12:00:00.000Z"))).toBe(59);
    expect(remainingSeconds(at("2026-10-14T12:00:30.000Z"))).toBe(29);
    expect(remainingSeconds(at("2026-10-14T12:00:59.999Z"))).toBe(0);
    expect(remainingSeconds(at("2026-10-14T12:01:00.000Z"))).toBe(59);
    expect(remainingSeconds(at("2026-10-14T13:07:12.000Z"))).toBe(47);
  });

  it("paints the wall clock on the first frame, not the placeholder", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:23.000Z"));
    const tab = openTab();
    await microtasks();
    expect(tab.countdown.textContent).toBe("36");
    tab.stop();
  });

  it("shows the same number in two tabs opened at different times", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:20.000Z"));
    const first = openTab();
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:00:47.000Z"));
    const second = openTab();
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:00:52.000Z"));
    first.tick();
    second.tick();
    expect(first.countdown.textContent).toBe("7");
    expect(second.countdown.textContent).toBe("7");
    first.stop();
    second.stop();
  });

  it("refreshes at :00 and not a moment before", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const tab = openTab();
    await microtasks();
    expect(tab.refreshes()).toBe(1);
    vi.setSystemTime(at("2026-10-14T12:00:59.900Z"));
    tab.tick();
    expect(tab.refreshes()).toBe(1);
    expect(tab.countdown.textContent).toBe("0");
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    expect(tab.refreshes()).toBe(2);
    expect(tab.countdown.textContent).toBe("59");
    tab.stop();
  });
});

describe("the roster a refresh carries", () => {
  const MAP = channel("hormuz");
  const AL_JAZEERA = channel("UCNye-wNBqNL5ZzHSJj3l8Bg");

  const refresh = (
    channels: RosterChannel[],
    upcoming: Roster["upcoming"] = [],
    streamers: Roster["streamers"] = [],
  ) => ({
    panels: {},
    rosters: { hormuz: { channels, upcoming, streamers } },
    strip: "",
  });

  const panelAt = () =>
    fakePanel("hormuz", {
      channels: [MAP, AL_JAZEERA],
      upcoming: [],
      streamers: [],
    });

  it("is handed to the panel when a channel drops, and only then", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const panel = panelAt();
    const tab = openTab({
      panels: [panel],
      payloads: [refresh([MAP, AL_JAZEERA]), refresh([MAP]), refresh([MAP])],
    });
    await microtasks();
    expect(panel.events).toEqual([]);
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events.length).toBe(1);
    expect(panel.events[0].offline.map((c) => c.key)).toEqual([AL_JAZEERA.key]);
    expect(panel.events[0].live).toEqual([]);
    expect(panel.dataset.roster).toBe(
      JSON.stringify({ channels: [MAP], upcoming: [], streamers: [] }),
    );
    vi.setSystemTime(at("2026-10-14T12:02:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events.length).toBe(1);
    tab.stop();
  });

  it("hands a channel that comes back as gone live", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const panel = fakePanel("hormuz", {
      channels: [MAP],
      upcoming: [],
      streamers: [],
    });
    const tab = openTab({
      panels: [panel],
      payloads: [refresh([MAP]), refresh([MAP, AL_JAZEERA])],
    });
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events.length).toBe(1);
    expect(panel.events[0].live.map((c) => c.key)).toEqual([AL_JAZEERA.key]);
    expect(panel.events[0].offline).toEqual([]);
    tab.stop();
  });

  it("hands a streamer that came on air to the panel, and only once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const MARIO = {
      title: "Mario Nawfal",
      short: "MARIO",
      url: "https://www.youtube.com/watch?v=abc12345678",
    };
    const panel = fakePanel("hormuz", {
      channels: [MAP],
      upcoming: [],
      streamers: [],
    });
    const tab = openTab({
      panels: [panel],
      payloads: [
        refresh([MAP]),
        refresh([MAP], [], [MARIO]),
        refresh([MAP], [], [MARIO]),
      ],
    });
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events.length).toBe(1);
    expect(panel.events[0].streamers).toEqual([MARIO]);
    vi.setSystemTime(at("2026-10-14T12:02:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events.length).toBe(1);
    tab.stop();
  });

  it("leaves a guest's panel alone: the roster never moves", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const panel = fakePanel("hormuz", {
      channels: [MAP],
      upcoming: [],
      streamers: [],
    });
    const tab = openTab({
      panels: [panel],
      payloads: [refresh([MAP]), refresh([MAP])],
    });
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    await microtasks();
    expect(panel.events).toEqual([]);
    tab.stop();
  });
});

describe("the reader the page was drawn for", () => {
  it("reloads the page when a poll answers for another reader", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const tab = openTab({
      readerState: "in:lifetime",
      payloads: [{ panels: {}, strip: "", reader: "out:guest" }],
    });
    await microtasks();
    expect(tab.reloads).toHaveBeenCalledTimes(1);
    tab.stop();
  });

  it("leaves the page alone while the reader has not moved", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const tab = openTab({
      readerState: "out:guest",
      payloads: [
        { panels: {}, strip: "", reader: "out:guest" },
        { panels: {}, strip: "", reader: "out:guest" },
      ],
    });
    await microtasks();
    vi.setSystemTime(at("2026-10-14T12:01:00.100Z"));
    tab.tick();
    await microtasks();
    expect(tab.refreshes()).toBe(2);
    expect(tab.reloads).not.toHaveBeenCalled();
    tab.stop();
  });

  it("leaves a page that never said which reader it holds alone", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const tab = openTab({
      payloads: [{ panels: {}, strip: "", reader: "out:guest" }],
    });
    await microtasks();
    expect(tab.reloads).not.toHaveBeenCalled();
    tab.stop();
  });

  it("leaves a payload with no reader of its own alone", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.400Z"));
    const tab = openTab({
      readerState: "out:guest",
      payloads: [{ panels: {}, strip: "" }],
    });
    await microtasks();
    expect(tab.reloads).not.toHaveBeenCalled();
    tab.stop();
  });
});

describe("the refresh URL", () => {
  it("asks for the shared line, so a refresh keeps it on the desk", () => {
    expect(refreshUrl("67483")).toBe("/desk/refresh?h=67483");
    expect(refreshUrl(null)).toBe("/desk/refresh");
    expect(refreshUrl(undefined)).toBe("/desk/refresh");
  });
});
