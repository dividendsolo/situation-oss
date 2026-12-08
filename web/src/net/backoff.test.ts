import { describe, expect, it, vi } from "vitest";
import { backoffMs, isTransientStatus, POLL_RETRY, withRetry } from "./backoff";

const noSleep = () => Promise.resolve();

describe("the backoff between attempts", () => {
  it("doubles from the base, and never passes the cap", () => {
    const top = () => 1;
    const policy = { baseMs: 250, capMs: 2000 };
    expect(backoffMs(0, policy, top)).toBe(250);
    expect(backoffMs(1, policy, top)).toBe(500);
    expect(backoffMs(2, policy, top)).toBe(1000);
    expect(backoffMs(3, policy, top)).toBe(2000);
    expect(backoffMs(4, policy, top)).toBe(2000);
    expect(backoffMs(9, policy, top)).toBe(2000);
  });

  it("keeps the jitter between half the window and the whole window", () => {
    const policy = { baseMs: 400, capMs: 8000 };
    expect(backoffMs(0, policy, () => 0)).toBe(200);
    expect(backoffMs(0, policy, () => 0.5)).toBe(300);
    expect(backoffMs(0, policy, () => 1)).toBe(400);
    for (let attempt = 0; attempt < 8; attempt++) {
      for (const roll of [0, 0.01, 0.25, 0.5, 0.99, 1]) {
        const wait = backoffMs(attempt, policy, () => roll);
        const window = Math.min(policy.capMs, policy.baseMs * 2 ** attempt);
        expect(wait).toBeGreaterThanOrEqual(Math.ceil(window / 2));
        expect(wait).toBeLessThanOrEqual(window);
      }
    }
  });
});

describe("retrying a call", () => {
  it("stops at the first good answer, without waiting", async () => {
    const sleep = vi.fn(noSleep);
    const run = vi.fn(async () => "ok");
    expect(await withRetry(run, { sleep })).toBe("ok");
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries a failing call, waits between attempts and never retries forever", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
    };
    const run = vi.fn(async () => {
      throw new Error("down");
    });
    await expect(
      withRetry(run, { attempts: 3, baseMs: 100, capMs: 1000, sleep }),
    ).rejects.toThrow("down");
    expect(run).toHaveBeenCalledTimes(3);
    expect(waits).toHaveLength(2);
    for (const [index, wait] of waits.entries()) {
      const window = Math.min(1000, 100 * 2 ** index);
      expect(wait).toBeGreaterThanOrEqual(window / 2);
      expect(wait).toBeLessThanOrEqual(window);
    }
  });

  it("hands the error back at once when it is not worth retrying", async () => {
    const run = vi.fn(async () => {
      throw new Error("404");
    });
    const sleep = vi.fn(noSleep);
    await expect(
      withRetry(run, {
        attempts: 5,
        sleep,
        retryable: (error) => (error as Error).message !== "404",
      }),
    ).rejects.toThrow("404");
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("lets a caller name the wait, e.g. a Retry-After from the server", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
    };
    let calls = 0;
    await withRetry(
      async () => {
        calls++;
        if (calls < 3) throw new Error("busy");
        return calls;
      },
      {
        attempts: 3,
        sleep,
        delayFor: ({ attempt, backoffMs: fallback }) =>
          attempt === 0 ? 40 : fallback,
      },
    );
    expect(waits[0]).toBe(40);
    expect(waits[1]).toBeGreaterThanOrEqual(250 / 2);
    expect(waits[1]).toBeLessThanOrEqual(POLL_RETRY.capMs);
  });

  it("runs a call once per attempt even when the count is nonsense", async () => {
    for (const attempts of [0, -3, 0.5, 1]) {
      const run = vi.fn(async () => "once");
      expect(await withRetry(run, { attempts, sleep: noSleep })).toBe("once");
      expect(run).toHaveBeenCalledTimes(1);
    }
  });
});

describe("the statuses worth a second try", () => {
  it("are the ones that mean busy or broken, never a refusal", () => {
    for (const status of [408, 425, 429, 500, 502, 503, 504])
      expect(isTransientStatus(status), String(status)).toBe(true);
    for (const status of [200, 301, 400, 401, 402, 403, 404, 422])
      expect(isTransientStatus(status), String(status)).toBe(false);
  });
});
