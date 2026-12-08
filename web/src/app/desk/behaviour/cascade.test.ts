import { afterEach, describe, expect, it, vi } from "vitest";
import { startCycle } from "./cycle";

type CyclePayload = { panels: Record<string, string>; strip: string };

type Anchor = {
  innerHTML: string;
  innerText: string;
  offsetHeight: number;
  textContent: string;
  style: { minHeight: string };
  writes: string[];
  querySelector: (selector: string) => null;
};

type Row = {
  dataset: { headlineId: string; sound: string };
  classList: {
    contains: (name: string) => boolean;
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
  };
  style: {
    setProperty: (name: string, value: string) => void;
    removeProperty: (name: string) => void;
  };
  hasAttribute: (name: string) => boolean;
  getBoundingClientRect: () => { top: number };
  dispatchEvent: (event: Event) => boolean;
  querySelector: (selector: string) => Anchor | null;
};

type Holder = {
  dataset: Record<string, string>;
  innerHTML: string;
  events: string[];
  querySelectorAll: (selector: string) => ArrayLike<Row>;
  dispatchEvent: (event: Event) => boolean;
};

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

const at = (time: string) => new Date(time).getTime();

const microtasks = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
};

const anchorOf = (markup: string, text: string): Anchor => {
  const writes: string[] = [];
  let content = text;
  const anchor: Anchor = {
    innerHTML: markup,
    innerText: text,
    offsetHeight: 24,
    textContent: content,
    style: { minHeight: "" },
    writes,
    querySelector: () => null,
  };
  Object.defineProperty(anchor, "textContent", {
    get: () => content,
    set: (value: string) => {
      content = value;
      writes.push(value);
    },
  });
  return anchor;
};

const rowOf = (id: string, anchor: Anchor, fresh: boolean): Row => {
  const classes = new Set<string>();
  return {
    dataset: { headlineId: id, sound: "" },
    classList: {
      contains: (name) => classes.has(name),
      add: (...names) => {
        for (const name of names) classes.add(name);
      },
      remove: (...names) => {
        for (const name of names) classes.delete(name);
      },
    },
    style: { setProperty: () => {}, removeProperty: () => {} },
    hasAttribute: (name) => name === "data-fresh" && fresh,
    getBoundingClientRect: () => ({ top: 0 }),
    dispatchEvent: () => true,
    querySelector: (selector) => (selector === "a" ? anchor : null),
  };
};

const line = (id: string, text: string, fresh: boolean) => {
  const markup = `<a href="/s/${id}">${text}</a>`;
  const anchor = anchorOf(markup, text);
  return { markup, anchor, row: rowOf(id, anchor, fresh) };
};

const holderOf = (wire: string) => {
  let rows: Row[] = [];
  let queued: Row[] | null = null;
  let html = "";
  const events: string[] = [];
  const holder: Holder = {
    dataset: { wire },
    innerHTML: "",
    events,
    querySelectorAll: () => rows,
    dispatchEvent: (event: Event) => {
      events.push(event.type);
      return true;
    },
  };
  Object.defineProperty(holder, "innerHTML", {
    get: () => html,
    set: (value: string) => {
      html = value;
      if (queued) {
        rows = queued;
        queued = null;
      }
    },
  });
  return {
    holder,
    draw: (next: Row[]) => {
      rows = next;
    },
    swap: (next: Row[]) => {
      queued = next;
    },
  };
};

const timerQueue = () => {
  const held = new Map<number, () => void>();
  const cleared: number[] = [];
  let seq = 0;
  const take = () => {
    const first = [...held.entries()][0];
    if (!first) return false;
    held.delete(first[0]);
    first[1]();
    return true;
  };
  return {
    setTimeout: (run: () => void) => {
      seq += 1;
      held.set(seq, run);
      return seq;
    },
    clearTimeout: (id: number) => {
      cleared.push(id);
      held.delete(id);
    },
    next: take,
    flush: () => {
      let guard = 0;
      while (guard < 5_000 && take()) guard += 1;
    },
    pending: () => [...held.keys()],
    cleared,
  };
};

const openWireTab = (
  holders: Holder[],
  initial: Array<Record<string, string>>,
) => {
  const queue = timerQueue();
  const listeners = new Map<string, () => void>();
  const announced: Array<number | null> = [];
  const payloads: CyclePayload[] = initial.map((panels) => ({
    panels,
    strip: "",
  }));
  const root = {
    dataset: {} as Record<string, string>,
    querySelector: () => null,
    querySelectorAll: (selector: string) =>
      selector === "[data-wire]" ? holders : [],
  };
  const doc = {
    hidden: false,
    readyState: "complete",
    addEventListener: (type: string, run: () => void) => {
      listeners.set(type, run);
    },
    removeEventListener: () => {},
    querySelectorAll: () => [],
  };
  hold("window", {
    matchMedia: () => ({ matches: false }),
    setTimeout: queue.setTimeout,
    clearTimeout: queue.clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    addEventListener: (type: string, run: () => void) => {
      listeners.set(type, run);
    },
    dispatchEvent: (event: Event) => {
      if (event.type !== "wire:new") return true;
      const { texts } = (
        event as CustomEvent<{ texts: Array<{ id: number | null }> }>
      ).detail;
      for (const item of texts) announced.push(item.id);
      return true;
    },
    location: { reload: vi.fn() },
  });
  hold("document", doc);
  const stop = startCycle(root as unknown as HTMLElement, {
    fetchRefresh: async () => payloads.shift() ?? { panels: {}, strip: "" },
  });
  return {
    queue,
    announced,
    serve: (panels: Record<string, string>) => {
      payloads.push({ panels, strip: "" });
    },
    wake: () => listeners.get("visibilitychange")?.(),
    stop,
  };
};

afterEach(() => {
  const globals = globalThis as unknown as Record<string, unknown>;
  for (const [key, value] of saved) globals[key] = value;
  saved.clear();
  vi.useRealTimers();
});

describe("the cascade when the wire is redrawn", () => {
  const FRESH = "Tankers stop at the Strait of Hormuz";
  const PANEL = "hormuz";

  const openPanel = async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.000Z"));
    const panel = holderOf(PANEL);
    const settled = line("1", "Iran closes the Strait of Hormuz", false);
    panel.draw([settled.row]);
    const tab = openWireTab([panel.holder], [{ [PANEL]: "<li>initial</li>" }]);
    await microtasks();
    return { panel, settled, tab };
  };

  const cascadeStart = async (open: Awaited<ReturnType<typeof openPanel>>) => {
    const { panel, settled, tab } = open;
    const land = line("2", FRESH, true);
    panel.swap([settled.row, land.row]);
    tab.serve({ [PANEL]: "<li>landing</li>" });
    tab.wake();
    await microtasks();
    return land;
  };

  it("lands a fresh line with the text it came with, and never rewrites it", async () => {
    const open = await openPanel();
    const { tab } = open;
    const land = await cascadeStart(open);
    tab.queue.flush();
    expect(land.anchor.writes).toEqual([]);
    expect(land.anchor.textContent).toBe(FRESH);
    expect(land.anchor.innerHTML).toBe(land.markup);
    expect(open.settled.anchor.writes).toEqual([]);
    tab.stop();
  });

  it("still announces every line of a cascade a refresh lands in the middle of", async () => {
    const open = await openPanel();
    const { panel, settled, tab } = open;
    const first = line("2", FRESH, true);
    const second = line("3", "Insurers pull cover for Gulf shipping", true);
    const third = line("4", "Brent jumps eight percent at the open", true);
    panel.swap([settled.row, first.row, second.row, third.row]);
    tab.serve({ [PANEL]: "<li>landing</li>" });
    tab.wake();
    await microtasks();
    tab.queue.next();
    expect(tab.announced).toHaveLength(1);
    panel.swap([
      line("1", "Iran closes the Strait of Hormuz", false).row,
      line("2", FRESH, true).row,
      line("3", "Insurers pull cover for Gulf shipping", true).row,
      line("4", "Brent jumps eight percent at the open", true).row,
    ]);
    tab.serve({ [PANEL]: "<li>landing</li>" });
    tab.wake();
    await microtasks();
    tab.queue.flush();
    expect([...tab.announced].sort()).toEqual([2, 3, 4]);
    expect([first, second, third].flatMap((row) => row.anchor.writes)).toEqual(
      [],
    );
    tab.stop();
  });

  it("announces in every panel the same refresh lands on", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-10-14T12:00:30.000Z"));
    const hormuz = holderOf("hormuz");
    const taiwan = holderOf("taiwan");
    const wasSettled = line("1", "Iran closes the Strait of Hormuz", false);
    const wasQuiet = line("3", "Freighters hold off the Taiwan Strait", false);
    hormuz.draw([wasSettled.row]);
    taiwan.draw([wasQuiet.row]);
    const tab = openWireTab(
      [hormuz.holder, taiwan.holder],
      [{ hormuz: "<li>initial</li>", taiwan: "<li>initial</li>" }],
    );
    await microtasks();
    const here = line("2", FRESH, true);
    const there = line("4", "Two carriers turn for Taipei", true);
    hormuz.swap([wasSettled.row, here.row]);
    taiwan.swap([wasQuiet.row, there.row]);
    tab.serve({ hormuz: "<li>landing</li>", taiwan: "<li>landing</li>" });
    tab.wake();
    await microtasks();
    tab.queue.flush();
    expect([...tab.announced].sort()).toEqual([2, 4]);
    expect(here.anchor.writes).toEqual([]);
    expect(there.anchor.writes).toEqual([]);
    tab.stop();
  });

  it("holds no timer id once the cascade has run", async () => {
    const open = await openPanel();
    const { tab } = open;
    const land = await cascadeStart(open);
    tab.queue.flush();
    expect(land.anchor.writes).toEqual([]);
    expect(tab.queue.pending()).toEqual([]);
    tab.stop();
    expect(tab.queue.cleared).toEqual([]);
  });
});
