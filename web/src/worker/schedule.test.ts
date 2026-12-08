import { validateQueueArgs } from "pg-boss/dist/attorney.js";
import { describe, expect, it } from "vitest";
import { testDatabase } from "@/test/database";
import { jobHandlers } from "./handlers";
import {
  DAILY_EXPIRY_SECONDS,
  POLL_RETRY_DELAY_MAX_SECONDS,
  POLL_RETRY_LIMIT,
  queuePolicy,
  SCHEDULE,
} from "./schedule";

describe("the worker schedule", () => {
  it("every scheduled job has a handler, and every handler is scheduled", async () => {
    const handlers = jobHandlers(await testDatabase(), {});
    expect(Object.keys(handlers).sort()).toEqual(
      SCHEDULE.map((job) => job.name).sort(),
    );
  });

  it("runs the wire, its LLM hold, X, aircraft and quotes every minute", () => {
    const everyMinute = SCHEDULE.filter((job) => job.cron === "* * * * *").map(
      (job) => job.name,
    );
    expect(everyMinute).toEqual([
      "wire-refresh",
      "wire-llm",
      "x-refresh",
      "aircraft",
      "quotes",
    ]);
  });

  it("skips X, EIA, the LLM hold and the live check without their keys instead of failing", async () => {
    const handlers = jobHandlers(await testDatabase(), {});
    expect(await handlers["eia-oil"]()).toEqual({
      skipped: "EIA_API_KEY is not set",
    });
    expect(await handlers["x-refresh"]()).toEqual({
      skipped: "X is off or X_BEARER_TOKEN is not set",
    });
    expect(await handlers["youtube-live"]()).toEqual({
      skipped: "YOUTUBE_API_KEY is not set",
    });
    expect(await handlers["wire-llm"]()).toEqual({
      skipped: "wire LLM is off",
    });
  });
});

describe("the queue every scheduled job runs on", () => {
  it("expires, so a job that hangs cannot be held forever", () => {
    for (const job of SCHEDULE) {
      expect(job.expireInSeconds, job.name).toBeGreaterThanOrEqual(60);
      expect(job.expireInSeconds, job.name).toBeLessThanOrEqual(
        DAILY_EXPIRY_SECONDS,
      );
    }
  });

  it("retries a failed job a capped number of times, never right away", () => {
    for (const job of SCHEDULE) {
      expect(job.retryLimit, job.name).toBeLessThanOrEqual(POLL_RETRY_LIMIT);
      if (job.retryLimit > 0) {
        expect(job.retryBackoff, job.name).toBe(true);
        expect(job.retryDelay, job.name).toBeGreaterThanOrEqual(1);
        expect(job.retryDelayMax, job.name).toBeGreaterThanOrEqual(
          job.retryDelay,
        );
        expect(job.retryDelayMax, job.name).toBeLessThanOrEqual(
          POLL_RETRY_DELAY_MAX_SECONDS,
        );
      } else {
        expect(job.retryDelay, job.name).toBe(0);
      }
    }
  });

  it("never retries the jobs that would spend money or send twice", () => {
    for (const name of [
      "wire-llm",
      "x-refresh",
      "daily-digest",
      "x-daily-post",
    ]) {
      expect(SCHEDULE.find((job) => job.name === name)?.retryLimit, name).toBe(
        0,
      );
    }
  });

  it("is a policy pg-boss accepts, so the worker can create every queue (#912)", () => {
    for (const job of SCHEDULE)
      expect(
        () => validateQueueArgs({ ...queuePolicy(job) }),
        job.name,
      ).not.toThrow();
  });

  it("hands pg-boss the policy as it stands, with nothing dropped", () => {
    for (const job of SCHEDULE)
      expect(queuePolicy(job)).toStrictEqual({
        expireInSeconds: job.expireInSeconds,
        retryLimit: job.retryLimit,
        retryDelay: job.retryDelay,
        retryBackoff: job.retryBackoff,
        ...(job.retryDelayMax === undefined
          ? {}
          : { retryDelayMax: job.retryDelayMax }),
      });
  });
});
