import { describe, expect, it } from "vitest";
import { headlines } from "@/db/schema";
import { testDatabase } from "./database";

const now = new Date("2026-10-11T12:00:00Z");

const line = (url: string) => ({
  url,
  title: "Hurricane Odette strengthens over the Atlantic",
  source: "Al Jazeera",
  postedAt: now,
  fetchedAt: now,
});

describe("the test database", () => {
  it("builds the schema once and comes back empty on every call", async () => {
    const bootStarted = performance.now();
    const first = await testDatabase();
    const boot = performance.now() - bootStarted;

    await first.insert(headlines).values(line("kept"));

    const resetStarted = performance.now();
    const second = await testDatabase();
    const reset = performance.now() - resetStarted;

    expect(await second.select().from(headlines)).toEqual([]);
    expect(reset * 4).toBeLessThan(boot);
  });
});
