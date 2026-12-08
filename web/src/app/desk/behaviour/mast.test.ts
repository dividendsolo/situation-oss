import { afterEach, describe, expect, it, vi } from "vitest";
import {
  noticeClock,
  readStreamers,
  startMast,
  streamerLabel,
  upcomingNotice,
} from "./mast";
import type { RosterStreamer } from "./roster";

describe("the masthead live label", () => {
  it("adds LIVE to a name that does not end in Live", () => {
    expect(streamerLabel("Mario Nawfal")).toBe("MARIO NAWFAL LIVE");
  });

  it("does not add LIVE again to a name that ends in Live", () => {
    expect(streamerLabel("Lookie Live")).toBe("LOOKIE LIVE");
  });

  it("reads the ending whatever its case", () => {
    expect(streamerLabel("lookie LIVE")).toBe("LOOKIE LIVE");
  });

  it("keeps a name that is only Live as it is", () => {
    expect(streamerLabel("Live")).toBe("LIVE");
  });

  it("keeps LIVE for a name whose last word only contains live", () => {
    expect(streamerLabel("Stay Alive")).toBe("STAY ALIVE LIVE");
    expect(streamerLabel("Clive")).toBe("CLIVE LIVE");
  });

  it("keeps LIVE for a name that ends in Live without a break", () => {
    expect(streamerLabel("LookieLive")).toBe("LOOKIELIVE LIVE");
  });
});

describe("the masthead countdown to a start", () => {
  const now = Math.floor(Date.parse("2026-10-19T12:58:50.000Z") / 1000);

  it("reads the time left as minutes and seconds, then hours", () => {
    expect(noticeClock(70)).toBe("1:10");
    expect(noticeClock(9)).toBe("0:09");
    expect(noticeClock(600)).toBe("10:00");
    expect(noticeClock(3661)).toBe("1:01:01");
  });

  it("names the channel and counts down to its start", () => {
    expect(upcomingNotice("TRT World", now + 70, now).text).toBe(
      "○ TRT WORLD LIVE IN 1:10",
    );
    expect(upcomingNotice("TRT World", now + 70, now).imminent).toBe(false);
  });

  it("blinks the last minute, and says any moment once the start has passed", () => {
    expect(upcomingNotice("TRT World", now + 60, now)).toEqual({
      text: "○ TRT WORLD LIVE IN 1:00",
      imminent: true,
    });
    expect(upcomingNotice("TRT World", now - 5, now).text).toBe(
      "○ TRT WORLD LIVE ANY MOMENT",
    );
  });

  it("says any moment for an entry with no start time", () => {
    expect(upcomingNotice("TRT World", null, now).text).toBe(
      "○ TRT WORLD LIVE ANY MOMENT",
    );
  });
});

type Listener = (event: unknown) => void;

type FakeEl = {
  tag: string;
  className: string;
  textContent: string;
  hidden: boolean;
  href: string;
  target: string;
  rel: string;
  dataset: Record<string, string>;
  children: FakeEl[];
  readonly childElementCount: number;
  parent: FakeEl | null;
  classList: {
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
    toggle: (name: string, on?: boolean) => void;
    contains: (name: string) => boolean;
  };
  append: (...nodes: FakeEl[]) => void;
  prepend: (child: FakeEl) => void;
  replaceChildren: (...nodes: FakeEl[]) => void;
  remove: () => void;
  matches: (selector: string) => boolean;
  querySelector: (selector: string) => FakeEl | null;
  addEventListener: () => void;
};

const dataKey = (name: string) =>
  name.replace(/-([a-z])/g, (_all, letter: string) => letter.toUpperCase());

const fakeEl = (tag: string): FakeEl => {
  const classes = new Set<string>();
  const el: FakeEl = {
    tag,
    className: "",
    textContent: "",
    hidden: false,
    href: "",
    target: "",
    rel: "",
    dataset: {},
    children: [],
    childElementCount: 0,
    parent: null,
    classList: {
      add: (...names: string[]) => {
        for (const name of names) classes.add(name);
      },
      remove: (...names: string[]) => {
        for (const name of names) classes.delete(name);
      },
      toggle: (name: string, on?: boolean) => {
        if (on === undefined) {
          if (classes.has(name)) classes.delete(name);
          else classes.add(name);
        } else if (on) classes.add(name);
        else classes.delete(name);
      },
      contains: (name: string) => classes.has(name),
    },
    append: (...nodes: FakeEl[]) => {
      for (const node of nodes) {
        node.parent = el;
        el.children.push(node);
      }
    },
    prepend: (child: FakeEl) => {
      child.parent = el;
      el.children.unshift(child);
    },
    replaceChildren: (...nodes: FakeEl[]) => {
      for (const child of el.children) child.parent = null;
      el.children = [];
      el.append(...nodes);
    },
    remove: () => {
      if (el.parent)
        el.parent.children = el.parent.children.filter((c) => c !== el);
      el.parent = null;
    },
    matches: (selector: string) => {
      const data = selector.match(/^\[data-([a-z-]+)\]$/);
      if (data) return Object.hasOwn(el.dataset, dataKey(data[1]));
      return el.tag === selector;
    },
    querySelector: (selector: string) => {
      if (el.matches(selector)) return el;
      for (const child of el.children) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    },
    addEventListener: () => {},
  };
  Object.defineProperty(el, "childElementCount", {
    get: () => el.children.length,
  });
  return el;
};

const textOf = (el: FakeEl): string =>
  `${el.textContent}${el.children.map(textOf).join("")}`;

const notices = (box: FakeEl) => box.children.map(textOf);

const links = (box: FakeEl) =>
  box.children.flatMap((child) => {
    const link = child.querySelector("a");
    return link ? [link.href] : [];
  });

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

afterEach(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const [key, value] of saved) globals[key] = value;
  saved.clear();
  vi.useRealTimers();
});

const MARIO: RosterStreamer = {
  title: "Mario Nawfal",
  short: "MARIO",
  url: "https://www.youtube.com/watch?v=rdadjhvKPuI",
};

const openMast = (streamers: RosterStreamer[]) => {
  const box = fakeEl("span");
  box.dataset.deskNotice = "";
  box.hidden = true;
  const root = fakeEl("div");
  root.dataset.streamers = JSON.stringify(streamers);
  root.append(box);
  const listeners = new Map<string, Listener>();
  hold("window", {
    location: { search: "" },
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id?: number) => clearTimeout(id),
    setInterval: (fn: () => void, ms?: number) => setInterval(fn, ms),
    clearInterval: (id?: number) => clearInterval(id),
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    dispatchEvent: () => true,
  });
  hold("document", { createElement: (tag: string) => fakeEl(tag) });
  hold("localStorage", { getItem: () => null, setItem: () => {} });
  const mast = startMast(root as unknown as HTMLElement);
  return {
    box,
    say: (live: RosterStreamer[]) =>
      listeners.get("situation:streamers")?.({ detail: live }),
    stop: mast.stop,
  };
};

describe("the streamers the masthead holds", () => {
  it("reads the streamers the page carried, and nothing from a broken list", () => {
    expect(readStreamers(JSON.stringify([MARIO]))).toEqual([MARIO]);
    expect(readStreamers(undefined)).toEqual([]);
    expect(readStreamers("[]")).toEqual([]);
    expect(readStreamers("{")).toEqual([]);
    expect(readStreamers('"Mario Nawfal"')).toEqual([]);
  });

  it("names one live when the desk loads, with the link, and holds it while the roster says live", () => {
    vi.useFakeTimers();
    const mast = openMast([MARIO]);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    expect(links(mast.box)).toEqual([MARIO.url]);
    expect(mast.box.hidden).toBe(false);
    vi.advanceTimersByTime(200_000);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    mast.stop();
  });

  it("adds one the roster says came on air, and drops it when the roster says offline", () => {
    vi.useFakeTimers();
    const mast = openMast([]);
    expect(notices(mast.box)).toEqual([]);
    mast.say([MARIO]);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    vi.advanceTimersByTime(200_000);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    mast.say([]);
    vi.advanceTimersByTime(2_000);
    expect(notices(mast.box)).toEqual([]);
    expect(mast.box.hidden).toBe(true);
    mast.stop();
  });

  it("takes a notice off the desk the moment its fade ends, not a second and a half later", () => {
    vi.useFakeTimers();
    const mast = openMast([MARIO]);
    mast.say([]);
    vi.advanceTimersByTime(249);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    expect(mast.box.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(notices(mast.box)).toEqual([]);
    expect(mast.box.hidden).toBe(true);
    mast.stop();
  });

  it("moves the link onto the new video when the same streamer restarts", () => {
    vi.useFakeTimers();
    const mast = openMast([MARIO]);
    const restarted = {
      ...MARIO,
      url: "https://www.youtube.com/watch?v=zzz99999999",
    };
    mast.say([restarted]);
    expect(notices(mast.box)).toEqual(["MARIO LIVE"]);
    expect(links(mast.box)).toEqual([restarted.url]);
    mast.stop();
  });

  it("holds nothing for a guest, who is handed no streamers at all", () => {
    const mast = openMast([]);
    expect(notices(mast.box)).toEqual([]);
    expect(mast.box.hidden).toBe(true);
    mast.stop();
  });
});
