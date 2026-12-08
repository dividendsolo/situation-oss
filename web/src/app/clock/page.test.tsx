import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CLOCK_HEADING, CLOCK_PATH, CLOCK_TITLE } from "@/clock/seo";
import { testDatabase } from "@/test/database";
import Clock, { metadata } from "./page";

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;

beforeAll(async () => {
  db = await testDatabase();
});

const SLUG = CLOCK_PATH.slice(1).toLowerCase();

describe("/clock", () => {
  it("names one phrase in its title, its H1 and its slug", async () => {
    const html = renderToStaticMarkup(await Clock());
    expect(metadata.title).toBe(CLOCK_TITLE);
    expect(html).toContain(`<h1>${CLOCK_HEADING}</h1>`);
    expect(CLOCK_TITLE.startsWith(`${CLOCK_HEADING}:`)).toBe(true);
    expect(CLOCK_HEADING.toLowerCase()).toContain(SLUG);
    expect(CLOCK_TITLE.toLowerCase()).toContain(SLUG);
  });

  it("fits a search result with the words people type", () => {
    expect(CLOCK_TITLE.length).toBeLessThanOrEqual(60);
    expect(CLOCK_TITLE).toContain("US");
    expect(CLOCK_TITLE).toContain("national debt");
  });
});
