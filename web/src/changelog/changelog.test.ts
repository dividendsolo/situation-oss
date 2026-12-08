import { describe, expect, it } from "vitest";
import { entryCount, parseChangelog, readChangelog } from "@/changelog/log";
import { currentDay, railScroll } from "@/changelog/rail";

describe("the changelog", () => {
  it("reads each release's day and entries in file order", () => {
    const log = parseChangelog(
      [
        "- date: 2026-10-11",
        "  entries:",
        '    - "One."',
        "- date: 2026-10-09",
        "  entries:",
        '    - "Two."',
        '    - "Three."',
      ].join("\n"),
    );
    expect(log).toEqual([
      { day: "2026-10-11", entries: ["One."] },
      { day: "2026-10-09", entries: ["Two.", "Three."] },
    ]);
  });

  it("reads config/changelog.yml newest first, every release with an entry", () => {
    const log = readChangelog();
    expect(log.length).toBeGreaterThan(1);
    for (const release of log) {
      expect(release.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(release.entries.length).toBeGreaterThan(0);
    }
    const days = log.map((release) => release.day);
    expect(days).toEqual([...days].sort().reverse());
  });

  it("counts entries as Rails did", () => {
    expect(entryCount(1)).toBe("1 ENTRY");
    expect(entryCount(7)).toBe("7 ENTRIES");
  });
});

describe("the changelog rail", () => {
  const sections = [
    { id: "d-3", top: -500 },
    { id: "d-2", top: 30 },
    { id: "d-1", top: 400 },
  ];

  it("marks the last day whose heading is within 40px of the top", () => {
    expect(currentDay(sections, false)).toBe("d-2");
    expect(
      currentDay([{ id: "d-3", top: 41 }, ...sections.slice(1)], false),
    ).toBe("d-3");
  });

  it("marks the oldest day once the page is scrolled to the bottom", () => {
    expect(currentDay(sections, true)).toBe("d-1");
  });

  it("scrolls the rail only as far as the marked date needs", () => {
    const rail = { scrollTop: 100, clientHeight: 200 };
    expect(railScroll(rail, { top: 150, height: 44 })).toBe(100);
    expect(railScroll(rail, { top: 40, height: 44 })).toBe(40);
    expect(railScroll(rail, { top: 300, height: 44 })).toBe(144);
  });
});
