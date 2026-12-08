import { afterEach, describe, expect, it, vi } from "vitest";
import {
  analyticsMetadata,
  readVisitorId,
  VISITOR_COOKIE,
  VISITOR_COOKIE_ATTRIBUTES,
  VISITOR_COOKIE_SECONDS,
  VISITOR_PATH,
  visitorCookie,
} from "./visitor";

const SITE = "situation.dividendsolo.com";
const ID = "9f2c".repeat(16);

const answer = (body: unknown, status = 200) => {
  const calls: string[] = [];
  const fetcher = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
};

describe("the visitor read", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the site's own tracker path for the id of the request that asks", async () => {
    const { calls, fetcher } = answer({ ok: true, visitor: ID });
    expect(await readVisitorId(SITE, fetcher)).toBe(ID);
    expect(calls).toEqual([`${VISITOR_PATH}?site=${SITE}`]);
    expect(VISITOR_PATH).toBe("/a/visitor");
  });

  it("answers no id for a request the counter does not count", async () => {
    const { fetcher } = answer({ ok: true, visitor: null });
    expect(await readVisitorId(SITE, fetcher)).toBeNull();
  });

  it("answers no id when the counter refuses the site", async () => {
    const { fetcher } = answer(
      { ok: false, reason: "site is not configured" },
      403,
    );
    expect(await readVisitorId(SITE, fetcher)).toBeNull();
  });

  it("gives up on a counter that never answers, inside the bound", async () => {
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("The operation was aborted.", "TimeoutError");
    }) as unknown as typeof fetch;
    expect(await readVisitorId(SITE, fetcher)).toBeNull();
  });

  it("answers no id for a body that is not the counter's", async () => {
    const { fetcher } = answer("<html>");
    expect(await readVisitorId(SITE, fetcher)).toBeNull();
  });

  it("hands on an id only in the counter's own shape", async () => {
    for (const visitor of ["a".repeat(63), ID.toUpperCase(), 7, ""]) {
      const { fetcher } = answer({ ok: true, visitor });
      expect(await readVisitorId(SITE, fetcher), String(visitor)).toBeNull();
    }
  });
});

describe("the visitor cookie", () => {
  it("holds the id for a day on the site's own path", () => {
    expect(VISITOR_COOKIE_SECONDS).toBe(24 * 60 * 60);
    expect(visitorCookie(ID)).toBe(
      `${VISITOR_COOKIE}=${ID}; Max-Age=${VISITOR_COOKIE_SECONDS}; ${VISITOR_COOKIE_ATTRIBUTES}`,
    );
    expect(VISITOR_COOKIE).toBe("analytics_visitor_id");
  });

  it("reads back an id the counter could have minted", () => {
    expect(
      analyticsMetadata(`session_token=abc; ${VISITOR_COOKIE}=${ID}`),
    ).toEqual({ analytics_visitor_id: ID });
  });

  it("reads back nothing else", () => {
    for (const header of [
      null,
      "session_token=abc",
      `${VISITOR_COOKIE}=`,
      `${VISITOR_COOKIE}=abc`,
      `${VISITOR_COOKIE}=${"a".repeat(63)}`,
      `${VISITOR_COOKIE}=${ID.toUpperCase()}`,
    ]) {
      expect(analyticsMetadata(header), String(header)).toEqual({});
    }
  });
});
