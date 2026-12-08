import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startStrip } from "./behaviour/tape";

const css = readFileSync(join(import.meta.dirname, "desk.css"), "utf8");
const TOKEN_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

type Played = { keyframes: unknown[]; options: unknown };

type FakePage = {
  hidden: boolean;
  dataset: Record<string, string>;
  classes: Set<string>;
  classList: {
    add: (name: string) => void;
    remove: (name: string) => void;
    toggle: (name: string, on: boolean) => void;
  };
  querySelectorAll: (selector: string) => unknown[];
  querySelector: () => null;
  addEventListener: () => void;
  setAttribute: () => void;
  style: { minWidth: string };
  title: string;
  animations: Played[];
  animate: (keyframes: unknown[], options: unknown) => void;
};

const page = (group: string): FakePage => {
  const classes = new Set<string>();
  const animations: Played[] = [];
  return {
    hidden: false,
    dataset: { group },
    classes,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, on) => {
        if (on) classes.add(name);
        else classes.delete(name);
      },
    },
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
    setAttribute: () => {},
    style: { minWidth: "" },
    title: "",
    animations,
    animate: (keyframes, options) => {
      animations.push({ keyframes, options });
    },
  };
};

type Target = { closest: (selector: string) => unknown };

const next = (): Target => ({
  closest: (selector) => (selector === ".strip-next" ? {} : null),
});

type FakeHolder = {
  querySelectorAll: (selector: string) => unknown[];
  addEventListener: (type: string, run: (event: unknown) => void) => void;
  removeEventListener: () => void;
  click: () => void;
};

const holderFor = (pages: FakePage[]): FakeHolder => {
  let onClick: ((event: unknown) => void) | undefined;
  return {
    querySelectorAll: (selector) => (selector === ".strip-page" ? pages : []),
    addEventListener: (_type, run) => {
      onClick = run;
    },
    removeEventListener: () => {},
    click: () => onClick?.({ target: next() }),
  };
};

const saved = new Map<string, unknown>();

const hold = (key: string, value: unknown) => {
  const globals = globalThis as unknown as Record<string, unknown>;
  if (!saved.has(key)) saved.set(key, globals[key]);
  globals[key] = value;
};

const showing = (pages: FakePage[]) =>
  pages.findIndex((candidate) => !candidate.hidden);

const worn = (pages: FakePage[]) =>
  pages.flatMap((candidate) => [...candidate.classes]);

const played = (pages: FakePage[]) =>
  pages.flatMap((candidate) => candidate.animations);

const FADE = [
  {
    keyframes: [{ opacity: 0 }, { opacity: 1 }],
    options: { duration: 200, easing: TOKEN_EASE },
  },
];

const start = (pages: FakePage[]) => {
  vi.useFakeTimers();
  hold("window", {
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  hold("getComputedStyle", () => ({ getPropertyValue: () => TOKEN_EASE }));
  const holder = holderFor(pages);
  const strip = startStrip(holder as unknown as HTMLElement);
  return { holder, strip };
};

afterEach(() => {
  for (const [key, value] of saved) {
    (globalThis as unknown as Record<string, unknown>)[key] = value;
  }
  saved.clear();
  vi.useRealTimers();
});

describe("the strip's page swap", () => {
  it("shows the next page in the same tick as the 15-second rotation", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { strip } = start(pages);

    expect(showing(pages)).toBe(0);
    vi.advanceTimersByTime(15_000);

    expect(showing(pages)).toBe(1);
    strip.stop();
  });

  it("shows the next page in the same tick on a NEXT click", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { holder, strip } = start(pages);

    holder.click();

    expect(showing(pages)).toBe(1);
    strip.stop();
  });

  it("carries no slide on the page it leaves or the page it enters", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { holder, strip } = start(pages);

    holder.click();
    vi.advanceTimersByTime(15_000);

    expect(showing(pages)).toBe(0);
    expect(worn(pages)).toEqual([]);
    strip.stop();
  });

  it("fades the page it enters in on the 15-second rotation", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { strip } = start(pages);

    vi.advanceTimersByTime(15_000);

    expect(played(pages)).toEqual(FADE);
    strip.stop();
  });

  it("fades the page it enters in on a NEXT click", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { holder, strip } = start(pages);

    holder.click();

    expect(played(pages)).toEqual(FADE);
    strip.stop();
  });

  it("bridges every page to the next, never back to the one it shows", () => {
    const pages = [page("MY TICKERS"), page("ENERGY"), page("METALS")];
    const { holder, strip } = start(pages);

    holder.click();
    holder.click();

    expect(pages[0].animations).toEqual([]);
    expect(pages[1].animations).toEqual(FADE);
    expect(pages[2].animations).toEqual(FADE);
    strip.stop();
  });

  it("shows the strip without a fade on mount", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { strip } = start(pages);

    expect(showing(pages)).toBe(0);
    expect(played(pages)).toEqual([]);
    strip.stop();
  });

  it("shows the strip without a fade when the minute refresh remounts it", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { holder, strip } = start(pages);

    holder.click();
    strip.remount();

    expect(showing(pages)).toBe(1);
    expect(played(pages)).toEqual(FADE);
    strip.stop();
  });

  it("does not re-fade the page it already shows", () => {
    const pages = [page("MY TICKERS")];
    const { holder, strip } = start(pages);

    vi.advanceTimersByTime(15_000);
    holder.click();

    expect(showing(pages)).toBe(0);
    expect(played(pages)).toEqual([]);
    strip.stop();
  });

  it("survives a strip that holds no page", () => {
    const { holder, strip } = start([]);

    expect(() => {
      holder.click();
      vi.advanceTimersByTime(15_000);
    }).not.toThrow();
    strip.stop();
  });

  it("keeps the rotation running off one pending timer", () => {
    const pages = [page("MY TICKERS"), page("ENERGY")];
    const { holder, strip } = start(pages);

    holder.click();
    vi.advanceTimersByTime(15_000);

    expect(vi.getTimerCount()).toBe(1);
    strip.stop();
  });
});

describe("the strip's stylesheet", () => {
  it("keeps no slide in or out for a strip page", () => {
    expect(css).not.toMatch(/@keyframes\s+desk-page-(in|out)\b/);
    expect(css).not.toMatch(/\.strip-page\.(leaving|entering)\b/);
  });
});
