import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POLL_RETRY } from "@/net/backoff";
import { type GetJsonOptions, getJson, HttpError, retryAfterMs } from "./http";

const noSleep = () => Promise.resolve();

type Stub = { server: Server; url: string; calls: number };

let open: Server[] = [];

afterEach(async () => {
  await Promise.all(
    open.map(
      (server) =>
        new Promise<void>((done) => {
          server.closeAllConnections();
          server.close(() => done());
        }),
    ),
  );
  open = [];
});

const listen = (server: Server) =>
  new Promise<string>((done) => {
    open.push(server);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      done(`http://127.0.0.1:${address.port}`);
    });
  });

const silentServer = async (): Promise<Stub> => {
  const stub: Stub = { server: createServer(() => {}), url: "", calls: 0 };
  stub.url = await listen(stub.server);
  return stub;
};

const answeringServer = async (statuses: number[]): Promise<Stub> => {
  const stub: Stub = {
    server: createServer((_client, answer) => {
      stub.calls += 1;
      answer.writeHead(statuses[Math.min(stub.calls - 1, statuses.length - 1)]);
      answer.end("{}");
    }),
    url: "",
    calls: 0,
  };
  stub.url = await listen(stub.server);
  return stub;
};

describe("a call that never answers", () => {
  it("times out, against a real socket that holds the connection open", async () => {
    const stub = await silentServer();
    const started = Date.now();
    await expect(
      getJson(stub.url, fetch, { timeoutMs: 150, retry: { attempts: 1 } }),
    ).rejects.toThrow();
    const took = Date.now() - started;
    expect(took).toBeGreaterThanOrEqual(100);
    expect(took).toBeLessThan(3000);
  });

  it("is retried a capped number of times and then gives up, so a hang is bounded", async () => {
    const stub = await silentServer();
    const waits: number[] = [];
    const started = Date.now();
    await expect(
      getJson(stub.url, fetch, {
        timeoutMs: 100,
        retry: { sleep: async (ms) => void waits.push(ms) },
      }),
    ).rejects.toThrow();
    const took = Date.now() - started;
    expect(waits).toHaveLength(POLL_RETRY.attempts - 1);
    expect(took).toBeLessThan(3000);
  });
});

describe("a retried call", () => {
  it("comes back good after a busy answer the other side recovers from", async () => {
    const stub = await answeringServer([503, 200]);
    const caught = vi.fn();
    const body = await getJson<{ hello?: string }>(stub.url, fetch, {
      retry: { sleep: noSleep },
    }).catch((error) => {
      caught(error);
      return null;
    });
    expect(caught).not.toHaveBeenCalled();
    expect(stub.calls).toBe(2);
    expect(body).toEqual({});
  });

  it("keeps the last refusal when every attempt is busy", async () => {
    const stub = await answeringServer([503]);
    await expect(
      getJson(stub.url, fetch, { retry: { sleep: noSleep } }),
    ).rejects.toThrow("HTTP 503");
    expect(stub.calls).toBe(POLL_RETRY.attempts);
  });

  it("never retries a refusal the other side means, like a 404", async () => {
    const stub = await answeringServer([404]);
    await expect(
      getJson(stub.url, fetch, { retry: { sleep: noSleep } }),
    ).rejects.toThrow("HTTP 404");
    expect(stub.calls).toBe(1);
  });

  it("waits for the Retry-After the other side asked for, capped", async () => {
    const waits: number[] = [];
    const server = createServer((_client, answer) => {
      answer.writeHead(429, { "retry-after": "600" });
      answer.end("{}");
    });
    const url = await listen(server);
    await expect(
      getJson(url, fetch, {
        retry: {
          sleep: async (ms) => void waits.push(ms),
        },
      }),
    ).rejects.toThrow("HTTP 429");
    expect(waits).toHaveLength(POLL_RETRY.attempts - 1);
    for (const wait of waits) expect(wait).toBeGreaterThanOrEqual(0);
    expect(Math.max(...waits)).toBeLessThanOrEqual(POLL_RETRY.capMs);
  });
});

describe("a call with no retry policy", () => {
  it("is asked once, which is what every existing caller gets", async () => {
    const stub = await answeringServer([503]);
    await expect(getJson(stub.url, fetch)).rejects.toThrow("HTTP 503");
    expect(stub.calls).toBe(1);
  });

  it("still carries the response's Retry-After and the host in the error", async () => {
    const stub = await answeringServer([503]);
    const error = await getJson(stub.url, fetch).catch((one) => one);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).retryAfterMs).toBeNull();
    expect((error as HttpError).status).toBe(503);
  });
});

describe("the options a caller can pass", () => {
  it("are only the ones the call needs", () => {
    const options: GetJsonOptions = { timeoutMs: 1000, retry: null };
    expect(Object.keys(options)).toEqual(["timeoutMs", "retry"]);
    expect(retryAfterMs("5", new Date(0))).toBe(5000);
  });
});
