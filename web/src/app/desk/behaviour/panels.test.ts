import { afterEach, describe, expect, it, vi } from "vitest";
import { deskColumnAudible, startPanels } from "./panels";
import { type Roster, type RosterChannel, rosterDiff } from "./roster";

type Listener = (event: unknown) => void;

type FakeNode = {
  className: string;
  textContent: string;
  innerHTML: string;
  title: string;
  type: string;
  hidden: boolean;
  src: string | undefined;
  href: string;
  dataset: Record<string, string>;
  children: FakeNode[];
  removed: boolean;
  style: { transition: string };
  rects: number;
  classList: {
    add: (name: string) => void;
    remove: (name: string) => void;
    toggle: (name: string, on?: boolean) => void;
    contains: (name: string) => boolean;
  };
  setAttribute: () => void;
  getAttribute: (name: string) => string | null;
  getBoundingClientRect: () => {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  append: (...nodes: FakeNode[]) => void;
  replaceChildren: (...nodes: FakeNode[]) => void;
  remove: () => void;
  after: () => void;
  addEventListener: (kind: string, listener: Listener) => void;
  fire: (kind: string, event?: unknown) => void;
};

const node = (): FakeNode => {
  const listeners = new Map<string, Listener[]>();
  const classes = new Set<string>();
  const el: FakeNode = {
    className: "",
    textContent: "",
    innerHTML: "",
    title: "",
    type: "",
    hidden: false,
    src: undefined,
    href: "",
    dataset: {},
    children: [],
    removed: false,
    style: { transition: "" },
    rects: 0,
    classList: {
      add: (name) => {
        classes.add(name);
      },
      remove: (name) => {
        classes.delete(name);
      },
      toggle: (name, on) => {
        if (on ?? !classes.has(name)) classes.add(name);
        else classes.delete(name);
      },
      contains: (name) => classes.has(name),
    },
    setAttribute: () => {},
    getAttribute: (name: string) => (name === "src" ? (el.src ?? null) : null),
    getBoundingClientRect: () => {
      el.rects += 1;
      return { top: 0, left: 0, width: 0, height: 0 };
    },
    append: (...nodes: FakeNode[]) => {
      el.children.push(...nodes);
    },
    replaceChildren: (...nodes: FakeNode[]) => {
      el.children = nodes;
    },
    remove: () => {
      el.removed = true;
    },
    after: () => {},
    addEventListener: (kind: string, listener: Listener) => {
      listeners.set(kind, [...(listeners.get(kind) ?? []), listener]);
    },
    fire: (kind: string, event: unknown = {}) => {
      for (const listener of listeners.get(kind) ?? []) listener(event);
    },
  };
  return el;
};

const panel = (roster: Roster, saved: string | null = null) => {
  const parts = {
    frame: node(),
    video: node(),
    fold: node(),
    name: node(),
    sound: node(),
    next: node(),
    mapLink: node(),
    filterButton: node(),
    filterMenu: node(),
  };
  parts.filterMenu.hidden = true;
  const filter = {
    contains: (target: unknown) =>
      target === parts.filterButton || target === parts.filterMenu,
  };
  parts.mapLink.dataset.mapHref = "/map/hormuz";
  const held = new Map<string, string>();
  if (saved !== null) held.set("situation-fold:hormuz", saved);
  hold("localStorage", {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, value),
  });
  const folds: { folded: boolean; transition: string }[] = [];
  let feedOnly = false;
  const listeners = new Map<string, Listener[]>();
  const el = {
    id: "hormuz",
    dataset: { roster: JSON.stringify(roster) } as Record<string, string>,
    classList: {
      add: () => {},
      remove: () => {},
      toggle: (name: string, on: boolean) => {
        if (name !== "feed-only") return;
        feedOnly = on;
        folds.push({ folded: on, transition: parts.video.style.transition });
      },
      contains: (name: string) => name === "feed-only" && feedOnly,
    },
    querySelector: (selector: string) => {
      if (selector === ".panel-video iframe") return parts.frame;
      if (selector === ".panel-video") return parts.video;
      if (selector === "[data-fold]") return parts.fold;
      if (selector === "[data-channel-name]") return parts.name;
      if (selector === "[data-video-sound]") return parts.sound;
      if (selector === "[data-video-next]") return parts.next;
      if (selector === "[data-map-link]") return parts.mapLink;
      if (selector === "[data-filter-button]") return parts.filterButton;
      if (selector === "[data-filter-menu]") return parts.filterMenu;
      if (selector === ".wire-filter") return filter;
      return null;
    },
    querySelectorAll: () => [],
    addEventListener: (kind: string, fn: Listener) => {
      listeners.set(kind, [...(listeners.get(kind) ?? []), fn]);
    },
    fire: (kind: string, event: unknown) => {
      for (const fn of listeners.get(kind) ?? []) fn(event);
    },
  };
  return { el, parts, folds, stored: () => held.get("situation-fold:hormuz") };
};

const MAP: RosterChannel = {
  key: "hormuz",
  url: "/map/hormuz/embed",
  title: "The Map",
  short: "MAP",
};

const ENFORCER: RosterChannel = {
  key: "UCM-eRxEc_TutiPIbOS1YYbw",
  url: "https://www.youtube-nocookie.com/embed/enc9?autoplay=1&mute=1",
  title: "The Enforcer",
  short: "ENFORCER",
};

const AL_JAZEERA: RosterChannel = {
  key: "aj",
  url: "/map/aj/embed",
  title: "Al Jazeera English",
  short: "AL JAZEERA",
};

const TRT: RosterChannel = {
  key: "trt",
  url: "/map/trt/embed",
  title: "TRT World",
  short: "TRT WORLD",
};

const held = (
  channels: RosterChannel[],
  upcoming: Roster["upcoming"] = [],
  streamers: Roster["streamers"] = [],
): Roster => ({ channels, upcoming, streamers });

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

const openDesk = (
  over: { roster?: Roster; full?: boolean; fold?: string | null } = {},
): {
  fire: (type: string, event: unknown) => void;
  events: { type: string; detail: unknown }[];
  frame: FakeNode;
  video: FakeNode;
  fold: FakeNode;
  folds: { folded: boolean; transition: string }[];
  stored: () => string | undefined;
  next: FakeNode;
  mapLink: FakeNode;
  filterButton: FakeNode;
  filterMenu: FakeNode;
  press: (type: string, event: unknown) => void;
  stop: () => void;
} => {
  const roster = over.roster ?? held([MAP]);
  const rig = panel(roster, over.fold ?? null);
  const events: { type: string; detail: unknown }[] = [];
  const root = {
    dataset: { full: over.full === false ? "false" : "true" },
    querySelectorAll: (selector: string) =>
      selector === ".panel" ? [rig.el] : [],
  };
  hold("window", {
    addEventListener: () => {},
    location: { origin: "https://situation.dividendsolo.com" },
    dispatchEvent: (event: { type: string; detail: unknown }) => {
      events.push({ type: event.type, detail: event.detail });
      return true;
    },
    setTimeout: (fn: () => void) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
  });
  const pressed = new Map<string, Listener[]>();
  hold("document", {
    readyState: "complete",
    createElement: () => node(),
    head: node(),
    addEventListener: (kind: string, fn: Listener) => {
      pressed.set(kind, [...(pressed.get(kind) ?? []), fn]);
    },
  });
  const stop = startPanels(root as unknown as HTMLElement);
  return {
    fire: rig.el.fire,
    events,
    frame: rig.parts.frame,
    video: rig.parts.video,
    fold: rig.parts.fold,
    folds: rig.folds,
    stored: rig.stored,
    next: rig.parts.next,
    mapLink: rig.parts.mapLink,
    filterButton: rig.parts.filterButton,
    filterMenu: rig.parts.filterMenu,
    press: (type: string, event: unknown) => {
      for (const fn of pressed.get(type) ?? []) fn(event);
    },
    stop,
  };
};

const moved = (from: Roster, to: Roster) => ({ detail: rosterDiff(from, to) });

type CopyTarget = {
  dataset: Record<string, string>;
  innerHTML: string;
  textContent: string;
  classList: { add: () => void; remove: () => void };
  closest: (selector: string) => CopyTarget | null;
};

const copyButton = (id: string, sharePath?: string): CopyTarget => {
  const row: CopyTarget = {
    dataset:
      sharePath === undefined
        ? { headlineId: id }
        : { headlineId: id, sharePath },
    innerHTML: "",
    textContent: "",
    classList: { add: () => {}, remove: () => {} },
    closest: () => null,
  };
  const button: CopyTarget = {
    dataset: {},
    innerHTML: "ICON",
    textContent: "",
    classList: { add: () => {}, remove: () => {} },
    closest: (selector: string) =>
      selector === ".wire-copy" ? button : selector === "li" ? row : null,
  };
  return button;
};

const pressCopy = async (id: string, sharePath?: string) => {
  const copied: string[] = [];
  const written: string[] = [];
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });
  const button = copyButton(id, sharePath);
  let markup = button.innerHTML;
  Object.defineProperty(button, "innerHTML", {
    get: () => markup,
    set: (value: string) => {
      written.push(value);
      markup = value;
    },
  });
  const desk = openDesk();
  desk.fire("click", { target: button });
  await Promise.resolve();
  desk.stop();
  return { copied, written };
};

const copyOf = async (id: string, sharePath?: string) =>
  (await pressCopy(id, sharePath)).copied;

afterEach(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const [key, value] of saved) globals[key] = value;
  saved.clear();
  vi.unstubAllGlobals();
});

describe("the link a row copies", () => {
  it("is the row's own path, token and all", async () => {
    expect(await copyOf("42", "/s/42?t=token-abc")).toEqual([
      "https://situation.dividendsolo.com/s/42?t=token-abc",
    ]);
  });

  it("is the plain share path when the row carries no token path", async () => {
    expect(await copyOf("42")).toEqual([
      "https://situation.dividendsolo.com/s/42",
    ]);
    expect(await copyOf("42", "/s/42")).toEqual([
      "https://situation.dividendsolo.com/s/42",
    ]);
  });
});

describe("the word a row shows while its link is copied", () => {
  it("arrives as its own element, so the confirmation can ease in", async () => {
    expect((await pressCopy("42")).written).toEqual([
      '<span class="wire-copy-say">COPIED</span>',
      "ICON",
    ]);
  });
});

describe("the notices a panel fires", () => {
  it("says a channel went live, and offers the button in the player", () => {
    const desk = openDesk({ roster: held([MAP]) });
    desk.fire("situation:roster", moved(held([MAP]), held([MAP, AL_JAZEERA])));
    expect(desk.events).toEqual([
      {
        type: "situation:livechange",
        detail: { title: "Al Jazeera English", state: "live" },
      },
    ]);
    expect(desk.video.children.map((chip) => chip.textContent)).toEqual([
      "▶ AL JAZEERA ENGLISH JUST WENT LIVE",
    ]);
    desk.stop();
  });

  it("says a channel went offline, and takes the button away", () => {
    const desk = openDesk({
      roster: held([MAP, AL_JAZEERA]),
    });
    desk.fire("situation:roster", moved(held([MAP]), held([MAP, AL_JAZEERA])));
    const chip = desk.video.children[0];
    expect(chip.removed).toBe(false);
    desk.fire("situation:roster", moved(held([MAP, AL_JAZEERA]), held([MAP])));
    expect(desk.events.map((event) => event.detail)).toEqual([
      { title: "Al Jazeera English", state: "live" },
      { title: "Al Jazeera English", state: "offline" },
    ]);
    expect(chip.removed).toBe(true);
    desk.stop();
  });

  it("counts an upcoming entry down from its start time", () => {
    const startsAt = "2026-10-19T13:00:00.000Z";
    const desk = openDesk({ roster: held([MAP]) });
    desk.fire(
      "situation:roster",
      moved(held([MAP]), held([MAP], [{ title: "TRT World", startsAt }])),
    );
    expect(desk.events).toEqual([
      {
        type: "situation:upcoming",
        detail: {
          title: "TRT World",
          startsAt: Math.floor(Date.parse(startsAt) / 1000),
        },
      },
    ]);
    desk.stop();
  });

  it("plays the channel that went live when its button is pressed", () => {
    const desk = openDesk({ roster: held([MAP]) });
    desk.fire("situation:roster", moved(held([MAP]), held([MAP, AL_JAZEERA])));
    expect(desk.frame.src).toBe(MAP.url);
    const chip = desk.video.children[0];
    chip.fire("click");
    expect(desk.frame.src).toBe(AL_JAZEERA.url);
    expect(chip.removed).toBe(true);
    desk.stop();
  });

  it("hands a streamer who goes on air to the masthead, and hands the set to it when one drops", () => {
    const streamer = {
      title: "Mario Nawfal",
      short: "MARIO",
      url: "https://www.youtube.com/watch?v=abc12345678",
    };
    const desk = openDesk({ roster: held([MAP]) });
    desk.fire(
      "situation:roster",
      moved(held([MAP]), held([MAP], [], [streamer])),
    );
    expect(desk.events).toEqual([
      { type: "situation:streamers", detail: [streamer] },
    ]);
    desk.events.length = 0;
    desk.fire(
      "situation:roster",
      moved(held([MAP], [], [streamer]), held([MAP])),
    );
    expect(desk.events).toEqual([{ type: "situation:streamers", detail: [] }]);
    desk.stop();
  });

  it("tells a guest nothing at all", () => {
    const desk = openDesk({
      roster: held([MAP]),
      full: false,
    });
    desk.fire(
      "situation:roster",
      moved(
        held([MAP]),
        held(
          [MAP, AL_JAZEERA, TRT],
          [{ title: "TRT World", startsAt: null }],
          [
            {
              title: "Mario Nawfal",
              short: "MARIO",
              url: "https://www.youtube.com/watch?v=abc12345678",
            },
          ],
        ),
      ),
    );
    expect(desk.events).toEqual([]);
    expect(desk.video.children).toEqual([]);
    desk.stop();
  });
});

describe("the map link in a column", () => {
  it("carries the stream the column is playing, and drops it on the map again", () => {
    const desk = openDesk({ roster: held([MAP, ENFORCER]) });
    expect(desk.mapLink.href).toBe("/map/hormuz");
    desk.next.fire("click");
    expect(desk.frame.src).toBe(ENFORCER.url);
    expect(desk.mapLink.href).toBe(`/map/hormuz?v=${ENFORCER.key}`);
    desk.next.fire("click");
    expect(desk.frame.src).toBe(MAP.url);
    expect(desk.mapLink.href).toBe("/map/hormuz");
    desk.stop();
  });
});

describe("the map a column is showing", () => {
  it("marks the video area a map while the map channel plays, and unmarks it after Next channel", () => {
    const desk = openDesk({ roster: held([MAP, ENFORCER]) });
    expect(desk.video.classList.contains("panel-map")).toBe(true);
    desk.next.fire("click");
    expect(desk.video.classList.contains("panel-map")).toBe(false);
    desk.next.fire("click");
    expect(desk.video.classList.contains("panel-map")).toBe(true);
    desk.stop();
  });
});

describe("the fold a column remembers", () => {
  it("lands the remembered fold without playing the collapse", () => {
    const desk = openDesk({ fold: "on" });
    expect(desk.folds).toEqual([{ folded: true, transition: "none" }]);
    expect(desk.video.rects).toBeGreaterThan(0);
    expect(desk.video.style.transition).toBe("");
    desk.stop();
  });

  it("plays the fold a reader clicks, and remembers the new state", () => {
    const desk = openDesk({ fold: "on" });
    desk.fold.fire("click", {});
    expect(desk.folds).toEqual([
      { folded: true, transition: "none" },
      { folded: false, transition: "" },
    ]);
    expect(desk.stored()).toBe("off");
    desk.fold.fire("click", {});
    expect(desk.folds.at(-1)).toEqual({ folded: true, transition: "" });
    expect(desk.stored()).toBe("on");
    desk.stop();
  });

  it("lands a panel nobody folded as it is", () => {
    const desk = openDesk();
    expect(desk.folds).toEqual([{ folded: false, transition: "none" }]);
    expect(desk.video.style.transition).toBe("");
    desk.stop();
  });
});

describe("the desk's column sound", () => {
  it("reads on for the situation that is audible, and off for the others", () => {
    hold("localStorage", {
      getItem: (key: string) =>
        key === "situation-audio:hormuz" ? "on" : null,
    });
    expect(deskColumnAudible("hormuz")).toBe(true);
    expect(deskColumnAudible("ukraine")).toBe(false);
  });
});

describe("the wire's source filter from the keyboard", () => {
  const keyed = (menu: FakeNode) => menu.classList.contains("is-keyed");
  const pointer = { detail: 1 };
  const keyboard = { detail: 0 };

  it("closes on Escape marked as keyed, so it skips the exit motion", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    expect(desk.filterMenu.hidden).toBe(false);
    desk.press("keydown", { key: "Escape" });
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.stop();
  });

  it("keeps the keyed press on when Enter opens it, so no fade plays", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", { detail: 0 });
    expect(desk.filterMenu.hidden).toBe(false);
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.stop();
  });

  it("marks a keyboard open and close as keyed, so neither plays a fade", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", { detail: 0 });
    expect(desk.filterMenu.hidden).toBe(false);
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.filterButton.fire("click", { detail: 0 });
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.stop();
  });

  it("drops the keyed mark when a pointer opens it, so the fade plays", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", { detail: 0 });
    desk.press("keydown", { key: "Escape" });
    desk.filterButton.fire("click", { detail: 1 });
    expect(desk.filterMenu.hidden).toBe(false);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("closes with no exit motion when the keyboard picks a source", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", keyboard);
    desk.filterMenu.children[0].fire("click", keyboard);
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.stop();
  });

  it("drops the keyed mark when the pointer opens it again", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    desk.press("keydown", { key: "Escape" });
    desk.filterButton.fire("click", pointer);
    expect(desk.filterMenu.hidden).toBe(false);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("keeps the entrance and the exit for the pointer", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.filterMenu.children[0].fire("click", pointer);
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("keeps the exit motion when the button closes it", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    desk.filterButton.fire("click", pointer);
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("fades out when a pointer closes what the keyboard opened", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", { detail: 0 });
    expect(keyed(desk.filterMenu)).toBe(true);
    desk.press("pointerdown", { target: node() });
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("keeps the exit motion when a pointer lands outside it", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    desk.press("pointerdown", { target: node() });
    expect(desk.filterMenu.hidden).toBe(true);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });

  it("ignores keys other than Escape", () => {
    const desk = openDesk();
    desk.filterButton.fire("click", pointer);
    desk.press("keydown", { key: "Enter" });
    expect(desk.filterMenu.hidden).toBe(false);
    expect(keyed(desk.filterMenu)).toBe(false);
    desk.stop();
  });
});
