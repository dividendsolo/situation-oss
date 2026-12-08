import { afterEach, describe, expect, it, vi } from "vitest";
import { headlines } from "@/db/schema";
import { testDatabase } from "@/test/database";
import { jobHandlers } from "./handlers";

afterEach(() => {
  vi.unstubAllGlobals();
});

const KEYED_JOBS = {
  "youtube-live": "YOUTUBE_API_KEY is not set",
  "eia-oil": "EIA_API_KEY is not set",
  "daily-digest": "RESEND_API_KEY is not set",
  "x-daily-post": "the X_CONSUMER_* and X_ACCESS_* keys are not set",
  "x-refresh": "X is off or X_BEARER_TOKEN is not set",
  "x-usage": "X is off or X_BEARER_TOKEN is not set",
};

describe("a self-hosted worker with only the database set", () => {
  it("skips every job whose key is missing, and calls no outside service for it", async () => {
    const fetch = vi.fn(() => {
      throw new Error("no outside call");
    });
    vi.stubGlobal("fetch", fetch);
    const handlers = jobHandlers(await testDatabase(), {
      DATABASE_URL: "postgres://situation@db/situation",
    });
    for (const [job, skipped] of Object.entries(KEYED_JOBS)) {
      await expect(handlers[job]()).resolves.toEqual({ skipped });
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("the daily archive job", () => {
  it("files the day's briefing and the days behind it, once", async () => {
    const db = await testDatabase();
    await db.insert(headlines).values({
      url: "https://example.com/daily-archive",
      title: "Iran launches missiles at Haifa",
      source: "@PressTV",
      postedAt: new Date("2026-11-24T10:30:00Z"),
      fetchedAt: new Date("2026-11-24T10:30:00Z"),
    });
    const handlers = jobHandlers(
      db,
      {},
      () => new Date("2026-11-25T15:00:00Z"),
    );

    await expect(handlers["daily-archive"]()).resolves.toEqual({
      recorded: ["2026-11-24"],
    });
    await expect(handlers["daily-archive"]()).resolves.toEqual({
      recorded: [],
    });
  });
});
