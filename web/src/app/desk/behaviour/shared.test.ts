import { describe, expect, it } from "vitest";
import {
  SHARED_CLASS,
  sharedIdOf,
  startSharedLine,
  withoutShared,
} from "./shared";

type FakeRow = {
  dataset: { headlineId: string };
  classes: string[];
  classList: { add: (name: string) => void };
};

const row = (id: string): FakeRow => {
  const classes: string[] = [];
  return {
    dataset: { headlineId: id },
    classes,
    classList: { add: (name: string) => classes.push(name) },
  };
};

const rig = (rows: () => FakeRow[], at: () => string) => {
  const replaced: string[] = [];
  const scrolled: string[] = [];
  const here = () => new URL(at(), "https://desk.test");
  const line = startSharedLine(
    { querySelectorAll: () => rows() } as unknown as ParentNode,
    {
      search: () => here().search,
      pathname: () => here().pathname,
      hash: () => here().hash,
      replace: (value) => replaced.push(value),
      scroll: (found) =>
        scrolled.push((found as unknown as FakeRow).dataset.headlineId),
    },
  );
  return { line, replaced, scrolled };
};

describe("the shared line in the address bar", () => {
  it("reads the line's id and drops only that parameter", () => {
    expect(sharedIdOf("?h=42")).toBe("42");
    expect(sharedIdOf("?view=2d&h=42&v=abc")).toBe("42");
    expect(sharedIdOf("?h=")).toBeNull();
    expect(sharedIdOf("")).toBeNull();
    expect(withoutShared("?h=42&view=2d")).toBe("?view=2d");
    expect(withoutShared("?h=42")).toBe("");
  });
});

describe("a shared line landing on the desk", () => {
  it("glows the row, centres it and leaves the address bar without h", () => {
    const rows = [row("41"), row("42")];
    const url = "https://desk.test/desk?h=42&view=2d#week";
    const { line, replaced, scrolled } = rig(
      () => rows,
      () => url,
    );
    expect(line.id).toBe("42");
    expect(line.landing(true)).toBe(true);
    expect(rows[1].classes).toEqual([SHARED_CLASS]);
    expect(rows[0].classes).toEqual([]);
    expect(scrolled).toEqual(["42"]);
    expect(replaced).toEqual(["/desk?view=2d#week"]);
  });

  it("re-glows and re-centres the line the first paint's swap replaced", () => {
    const rows = [row("42")];
    const { line, replaced, scrolled } = rig(
      () => rows,
      () => "/desk?h=42",
    );
    expect(line.landing(true)).toBe(true);
    rows[0].classes.length = 0;
    expect(line.landing(true)).toBe(true);
    expect(rows[0].classes).toEqual([SHARED_CLASS]);
    expect(replaced).toEqual(["/desk"]);
    expect(scrolled).toEqual(["42", "42"]);
  });

  it("lets the glow go when a later refresh replaces the column", () => {
    const rows = [row("42")];
    const { line, scrolled } = rig(
      () => rows,
      () => "/desk?h=42",
    );
    expect(line.landing(true)).toBe(true);
    rows[0].classes.length = 0;
    expect(line.landing(false)).toBe(false);
    expect(rows[0].classes).toEqual([]);
    expect(scrolled).toEqual(["42"]);
  });

  it("does nothing for h that is not on the desk", () => {
    const rows = [row("41"), row("40")];
    const { line, replaced, scrolled } = rig(
      () => rows,
      () => "/desk?h=42",
    );
    expect(line.landing(true)).toBe(false);
    expect(line.landing(false)).toBe(false);
    expect(replaced).toEqual([]);
    expect(scrolled).toEqual([]);
  });

  it("glows a line the desk only brings on a later refresh", () => {
    let rows: FakeRow[] = [row("41")];
    const { line, replaced, scrolled } = rig(
      () => rows,
      () => "/desk?h=42",
    );
    expect(line.landing(true)).toBe(false);
    rows = [row("42"), row("41")];
    expect(line.landing(false)).toBe(true);
    expect(rows[0].classes).toEqual([SHARED_CLASS]);
    expect(replaced).toEqual(["/desk"]);
    expect(scrolled).toEqual(["42"]);
  });

  it("does nothing on a desk with no h", () => {
    const rows = [row("42")];
    const { line, replaced, scrolled } = rig(
      () => rows,
      () => "/desk",
    );
    expect(line.id).toBeNull();
    expect(line.landing(true)).toBe(false);
    expect(rows[0].classes).toEqual([]);
    expect(replaced).toEqual([]);
    expect(scrolled).toEqual([]);
  });
});

const centring = (reduce: boolean) => {
  const options: ScrollIntoViewOptions[] = [];
  const globals = globalThis as unknown as Record<string, unknown>;
  const saved = globals.matchMedia;
  globals.matchMedia = () => ({ matches: reduce });
  try {
    const target = {
      dataset: { headlineId: "42" },
      classList: { add: () => {} },
      scrollIntoView: (how?: ScrollIntoViewOptions) => options.push(how ?? {}),
    };
    const line = startSharedLine(
      { querySelectorAll: () => [target] } as unknown as ParentNode,
      {
        search: () => "?h=42",
        pathname: () => "/desk",
        hash: () => "",
        replace: () => {},
      },
    );
    expect(line.landing(true)).toBe(true);
  } finally {
    globals.matchMedia = saved;
  }
  return options;
};

describe("the shared line's centring", () => {
  it("glides the row into view when motion is welcome", () => {
    expect(centring(false)).toEqual([
      { block: "center", inline: "center", behavior: "smooth" },
    ]);
  });

  it("lands the row at once when the reader asked for reduced motion", () => {
    expect(centring(true)).toEqual([
      { block: "center", inline: "center", behavior: "auto" },
    ]);
  });
});
