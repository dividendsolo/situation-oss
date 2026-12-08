import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { readChangelog } from "@/changelog/log";
import type { Visitor } from "@/desk/visitor";
import Changelog, { metadata } from "./page";

const now = new Date("2026-11-01T00:00:00Z");

const guest: Visitor = {
  person: null,
  access: accessFor(null, now),
  tester: false,
  viewAs: null,
};

vi.mock("@/desk/visitor", () => ({
  currentVisitor: async () => guest,
}));

const newest = readChangelog()[0];

const rendered = async () => renderToStaticMarkup(await Changelog());

const escaped = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/'/g, "&#x27;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

describe("the changelog page", () => {
  it("shows the newest day's ships", async () => {
    const html = await rendered();
    expect(html).toContain(newest.day);
    expect(html).toContain(escaped(newest.entries[0]));
  });

  it("carries the byline linking to the author page", async () => {
    expect(await rendered()).toMatch(
      /By <a[^>]*href="\/about"[^>]*>James<\/a>/,
    );
  });

  it("sells the page as itself in a search result: the topic first, the brand last", () => {
    const title = String(metadata.title);
    expect(title).toContain("Changelog");
    expect(title).toContain("live world map");
    expect(title.endsWith("· Situation")).toBe(true);
    expect(title.length).toBeGreaterThanOrEqual(50);
    expect(title.length).toBeLessThanOrEqual(60);
  });
});
