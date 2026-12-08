import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANALYTICS_PAYMENTS_URL,
  PAYMENT_TIMEOUT_MS,
  paymentFromOrder,
  paymentPoster,
} from "./payment";

const SITE = "situation.dividendsolo.com";
const VISITOR = "9f2c".repeat(16);
const TOKEN = "payments-token-for-tests";

const order = (over: Record<string, unknown> = {}) => ({
  id: "ord_01JABC",
  currency: "usd",
  total_amount: 4900,
  created_at: "2026-11-14T01:02:03Z",
  metadata: { analytics_visitor_id: VISITOR },
  ...over,
});

const env = { PAYMENTS_TOKEN: TOKEN };

const posted = () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response("", { status: 202 });
  });
  return { calls, fetcher: fetcher as unknown as typeof fetch };
};

describe("the payment an order makes", () => {
  it("names this site, Polar, the order and its money in minor units", () => {
    expect(paymentFromOrder(order())).toEqual({
      site: SITE,
      provider: "polar",
      transaction_id: "ord_01JABC",
      amount: 4900,
      currency: "usd",
      visitor: VISITOR,
      paid_at: "2026-11-14T01:02:03.000Z",
    });
  });

  it("drops a visitor nobody minted, so the payment is unattributed", () => {
    for (const value of [
      "",
      "abc",
      VISITOR.slice(1),
      VISITOR.toUpperCase(),
      7,
    ]) {
      const payment = paymentFromOrder(
        order({ metadata: { analytics_visitor_id: value } }),
      );
      expect(payment?.visitor).toBeUndefined();
      expect(payment?.transaction_id).toBe("ord_01JABC");
    }
    expect(paymentFromOrder(order({ metadata: {} }))?.visitor).toBeUndefined();
    expect(
      paymentFromOrder(order({ metadata: undefined }))?.visitor,
    ).toBeUndefined();
  });

  it("leaves out a time that is not a time", () => {
    expect(
      paymentFromOrder(order({ created_at: "soon" }))?.paid_at,
    ).toBeUndefined();
    expect(
      paymentFromOrder(order({ created_at: undefined }))?.paid_at,
    ).toBeUndefined();
  });

  it("is no payment at all without an id, a currency or money", () => {
    for (const over of [
      { id: "" },
      { id: 7 },
      { id: "x".repeat(256) },
      { currency: "us" },
      { currency: 840 },
      { total_amount: "4900" },
      { total_amount: 49.5 },
      { total_amount: 100_000_001 },
    ]) {
      expect(paymentFromOrder(order(over)), JSON.stringify(over)).toBeNull();
    }
    expect(paymentFromOrder(null)).toBeNull();
    expect(paymentFromOrder("order")).toBeNull();
  });

  it("takes a refund's own negative amount", () => {
    expect(paymentFromOrder(order({ total_amount: -4900 }))?.amount).toBe(
      -4900,
    );
  });
});

describe("posting a payment to our own analytics", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the payment with the collector's token", async () => {
    const { calls, fetcher } = posted();
    expect(await paymentPoster(env, fetcher)(order())).toBe(true);
    expect(calls[0].url).toBe(ANALYTICS_PAYMENTS_URL);
    expect(ANALYTICS_PAYMENTS_URL).toBe(
      "https://analytics.dividendsolo.com/api/payments",
    );
    expect(calls[0].init.method).toBe("POST");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers["content-type"]).toBe("application/json");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      site: SITE,
      provider: "polar",
      transaction_id: "ord_01JABC",
      amount: 4900,
      currency: "usd",
      visitor: VISITOR,
      paid_at: "2026-11-14T01:02:03.000Z",
    });
  });

  it("bounds the post, because Polar times a delivery out at ten seconds", async () => {
    const { calls, fetcher } = posted();
    await paymentPoster(env, fetcher)(order());
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(PAYMENT_TIMEOUT_MS).toBe(2000);
  });

  it("sends nothing without the token, and never opens the collector", async () => {
    const { calls, fetcher } = posted();
    expect(await paymentPoster({}, fetcher)(order())).toBe(false);
    expect(calls).toEqual([]);
  });

  it("sends nothing for an order that is no payment", async () => {
    const { calls, fetcher } = posted();
    expect(await paymentPoster(env, fetcher)({ id: "" })).toBe(false);
    expect(calls).toEqual([]);
  });

  it("reports a refused post without throwing", async () => {
    const fetcher = vi.fn(
      async () => new Response("", { status: 500 }),
    ) as unknown as typeof fetch;
    expect(await paymentPoster(env, fetcher)(order())).toBe(false);
  });

  it("reports a collector it cannot reach without throwing", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await paymentPoster(env, fetcher)(order())).toBe(false);
  });
});
