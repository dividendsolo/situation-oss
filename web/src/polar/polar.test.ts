import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { type AccessLevel, accessFor } from "@/access/access";
import type { PaymentPost } from "@/analytics/payment";
import { createAuth } from "@/auth/auth";
import type { AnyDatabase } from "@/db/database";
import * as schema from "@/db/schema";
import { testDatabase } from "@/test/database";
import { confirmCheckout, receiveWebhook, startCheckout } from "./flows";
import { PLANS } from "./plans";
import {
  type Checkout,
  createPolar,
  type Polar,
  type PolarEnv,
  PolarError,
  planForProduct,
  polarConfigured,
  polarProductId,
  polarProductIds,
  validSignature,
} from "./polar";

const SECRET = `whsec_${Buffer.from("test-secret-bytes-0123456789").toString("base64")}`;
const PRODUCT = "prod-49";
const env = { POLAR_WEBHOOK_SECRET: SECRET, POLAR_PRODUCT_ID: PRODUCT };
const MONTHLY = "prod-monthly";
const YEARLY = "prod-yearly";
const subscriptions = {
  ...env,
  POLAR_ACCESS_TOKEN: "t",
  POLAR_PRODUCT_ID_MONTHLY: MONTHLY,
  POLAR_PRODUCT_ID_YEARLY: YEARLY,
};
const SANDBOX = {
  POLAR_SANDBOX: "1",
  POLAR_SANDBOX_TOKEN: "sandbox-token",
  POLAR_PRODUCT_ID_MONTHLY: "p",
};
const now = new Date("2026-10-11T12:00:00Z");
const baseURL = "http://localhost:3000";

let db: AnyDatabase;
let auth: ReturnType<typeof createAuth>;

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async () => {},
    baseURL,
    secret: "test-secret-that-is-long-enough-for-better-auth",
    now: () => now,
  });
});

const person = async (email: string) =>
  (
    await db.select().from(schema.people).where(eq(schema.people.email, email))
  )[0];

const count = async (email: string) =>
  (await db.select().from(schema.people).where(eq(schema.people.email, email)))
    .length;

const credentials = async (personId: string) =>
  await db
    .select()
    .from(schema.accounts)
    .where(
      and(
        eq(schema.accounts.userId, personId),
        eq(schema.accounts.providerId, "credential"),
      ),
    );

let messages = 0;

const deliver = (
  event: unknown,
  {
    key,
    at = now,
    env: webhookEnv = env,
    polar,
    postPayment,
  }: {
    key?: Buffer | string;
    at?: Date;
    env?: PolarEnv;
    polar?: Polar;
    postPayment?: PaymentPost;
  } = {},
) => {
  const body = JSON.stringify(event);
  const id = `msg_${++messages}`;
  const ts = String(Math.floor(at.getTime() / 1000));
  const signingKey =
    key ?? Buffer.from(SECRET.slice("whsec_".length), "base64");
  const sig = createHmac("sha256", signingKey)
    .update(`${id}.${ts}.${body}`)
    .digest("base64");
  return receiveWebhook({
    db,
    env: webhookEnv,
    polar,
    postPayment,
    body,
    headers: new Headers({
      "webhook-id": id,
      "webhook-timestamp": ts,
      "webhook-signature": `v1,${sig}`,
    }),
    now,
  });
};

const paid = (
  email: string,
  {
    product = PRODUCT,
    id = `order-${email}`,
    order = {},
  }: { product?: string; id?: string; order?: Record<string, unknown> } = {},
) => ({
  type: "order.paid",
  data: { id, product_id: product, customer: { email }, ...order },
});

const fakePolar = (checkout: Partial<Checkout> | Error): Polar => ({
  createCheckout: async () => ({
    id: "cx",
    url: "https://sandbox.polar.sh/checkout/x",
  }),
  checkout: async () => {
    if (checkout instanceof Error) throw checkout;
    return { id: "c", product_id: PRODUCT, ...checkout };
  },
  disputes: async () => [],
});

const sessionCookie = async (personId: string) => {
  const { headers } = await auth.api.signInBuyer({
    body: { personId },
    headers: new Headers(),
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .find((c) => c.includes("session_token"));
  if (!cookie) throw new Error("no session cookie");
  return cookie.split(";")[0];
};

const accessOf = (
  user:
    | {
        access: string;
        freeWeekEndsAt?: Date | null;
        subscriptionEndsAt?: Date | null;
      }
    | undefined,
) =>
  accessFor(
    user
      ? {
          access: user.access as AccessLevel,
          freeWeekEndsAt: user.freeWeekEndsAt ?? null,
          subscriptionEndsAt: user.subscriptionEndsAt ?? null,
        }
      : null,
    now,
  );

const sessionFor = (cookie: string) =>
  auth.api.getSession({ headers: new Headers({ cookie }) });

describe("the Polar webhook", () => {
  it("a signed order.paid makes the email a lifetime buyer, once", async () => {
    expect(await deliver(paid("buyer@example.com"))).toBe(202);
    const buyer = await person("buyer@example.com");
    expect(buyer.access).toBe("lifetime");
    expect(accessFor(buyer, now).live).toBe(true);
    expect(buyer.confirmedAt).toBeNull();
    expect(buyer.emailVerified).toBe(false);
    expect(buyer.dailySubscribed).toBe(false);
    expect(await deliver(paid("buyer@example.com", { id: "order-2" }))).toBe(
      202,
    );
    expect(await count("buyer@example.com")).toBe(1);
    expect((await person("buyer@example.com")).polarOrderId).toBe(
      "order-buyer@example.com",
    );
  });

  it("a bad signature is rejected and changes nothing", async () => {
    expect(await deliver(paid("thief@example.com"), { key: "wrong-key" })).toBe(
      403,
    );
    expect(await count("thief@example.com")).toBe(0);
  });

  it("a signature older than five minutes is rejected", async () => {
    const at = new Date(now.getTime() - 301_000);
    expect(await deliver(paid("late-sig@example.com"), { at })).toBe(403);
    expect(await count("late-sig@example.com")).toBe(0);
  });

  it("a signature made with the raw secret string is rejected", async () => {
    expect(await deliver(paid("old@example.com"), { key: SECRET })).toBe(403);
    expect(await count("old@example.com")).toBe(0);
  });

  it("another product does not make a buyer", async () => {
    expect(
      await deliver(paid("other@example.com", { product: "prod-other" })),
    ).toBe(202);
    expect(await count("other@example.com")).toBe(0);
  });

  it("another event type is accepted and changes nothing", async () => {
    expect(
      await deliver({
        type: "order.created",
        data: paid("x@example.com").data,
      }),
    ).toBe(202);
    expect(await count("x@example.com")).toBe(0);
  });

  it("posts the paid order to our own analytics with the visitor its checkout carried", async () => {
    const visitor = "9f2c".repeat(16);
    const sent: unknown[] = [];
    const order = paid("paying@example.com", {
      id: "order-paying",
      order: { metadata: { analytics_visitor_id: visitor } },
    });
    expect(
      await deliver(order, {
        postPayment: async (given) => {
          sent.push(given);
          return true;
        },
      }),
    ).toBe(202);
    expect(sent).toEqual([order.data]);
  });

  it("grants the access first, so the post is never what holds it", async () => {
    let accessWhenPosted: string | null = null;
    expect(
      await deliver(paid("held@example.com", { id: "order-held" }), {
        postPayment: async () => {
          accessWhenPosted = (await person("held@example.com"))?.access ?? null;
          return true;
        },
      }),
    ).toBe(202);
    expect(accessWhenPosted).toBe("lifetime");
  });

  it("keeps the access when the payment post fails", async () => {
    expect(
      await deliver(paid("unposted@example.com", { id: "order-unposted" }), {
        postPayment: async () => false,
      }),
    ).toBe(202);
    expect((await person("unposted@example.com"))?.access).toBe("lifetime");
  });

  it("reaches no analytics for another product's order", async () => {
    const sent: unknown[] = [];
    expect(
      await deliver(paid("other@example.com", { product: "prod-other" }), {
        postPayment: async (given) => {
          sent.push(given);
          return true;
        },
      }),
    ).toBe(202);
    expect(sent).toEqual([]);
  });

  it("reaches no analytics for a subscription event, which is no payment", async () => {
    const sent: unknown[] = [];
    expect(
      await deliver(
        {
          type: "subscription.active",
          data: {
            id: "sub-9",
            status: "active",
            product_id: YEARLY,
            customer: { email: "subscribed@example.com" },
            current_period_end: new Date(
              now.getTime() + 365 * 86_400_000,
            ).toISOString(),
          },
        },
        {
          env: subscriptions,
          postPayment: async (given) => {
            sent.push(given);
            return true;
          },
        },
      ),
    ).toBe(202);
    expect(sent).toEqual([]);
  });

  it("a signed body that is not JSON is a bad request", async () => {
    const body = "{nope";
    const id = "msg_bad";
    const ts = String(Math.floor(now.getTime() / 1000));
    const sig = createHmac(
      "sha256",
      Buffer.from(SECRET.slice("whsec_".length), "base64"),
    )
      .update(`${id}.${ts}.${body}`)
      .digest("base64");
    const status = await receiveWebhook({
      db,
      env,
      body,
      headers: new Headers({
        "webhook-id": id,
        "webhook-timestamp": ts,
        "webhook-signature": `v1,${sig}`,
      }),
      now,
    });
    expect(status).toBe(400);
  });

  it("a confirmed row keeps its password when the webhook grants lifetime", async () => {
    const confirmedAt = new Date(now.getTime() - 86_400_000);
    await db.insert(schema.people).values({
      id: "acct",
      email: "acct@example.com",
      emailVerified: true,
      access: "free_week",
      confirmedAt,
      unsubscribeToken: "acct-token",
    });
    await db.insert(schema.accounts).values({
      id: "acct-account",
      accountId: "acct",
      providerId: "credential",
      userId: "acct",
      password: bcrypt.hashSync("acct-pass-2026", 4),
    });
    expect(await deliver(paid("Acct@Example.com", { id: "order-acct" }))).toBe(
      202,
    );
    expect(await count("acct@example.com")).toBe(1);
    const buyer = await person("acct@example.com");
    expect(buyer.access).toBe("lifetime");
    expect(buyer.confirmedAt).toEqual(confirmedAt);
    expect(buyer.polarOrderId).toBe("order-acct");
    expect(await credentials(buyer.id)).toHaveLength(1);
    const signIn = await auth.api.signInEmail({
      body: { email: "acct@example.com", password: "acct-pass-2026" },
      asResponse: true,
    });
    expect(signIn.status).toBe(200);
  });

  it("a purchase drops a password a stranger pre-registered on the buyer's email", async () => {
    await auth.api.signUpEmail({
      body: {
        email: "pre-registered@example.com",
        password: "stranger-pass-2026",
        name: "",
      },
    });
    const pre = await person("pre-registered@example.com");
    expect(pre.confirmedAt).toBeNull();
    expect(await credentials(pre.id)).toHaveLength(1);
    expect(
      await deliver(paid("pre-registered@example.com", { id: "order-pre" })),
    ).toBe(202);
    const buyer = await person("pre-registered@example.com");
    expect(buyer.access).toBe("lifetime");
    expect(buyer.emailVerified).toBe(false);
    expect(buyer.confirmedAt).toBeNull();
    expect(await credentials(buyer.id)).toHaveLength(0);
    const signIn = await auth.api.signInEmail({
      body: {
        email: "pre-registered@example.com",
        password: "stranger-pass-2026",
      },
      asResponse: true,
    });
    expect(signIn.status).not.toBe(200);
  });

  it("a monthly order makes the buyer live until the period ends", async () => {
    const periodEnd = new Date(now.getTime() + 30 * 86_400_000);
    expect(
      await deliver(
        {
          type: "order.paid",
          data: {
            id: "order-sub-1",
            product_id: MONTHLY,
            customer: { email: "monthly@example.com" },
            subscription: {
              id: "sub-1",
              current_period_end: periodEnd.toISOString(),
            },
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("monthly@example.com");
    expect(buyer.access).toBe("subscription");
    expect(buyer.subscriptionEndsAt).toEqual(periodEnd);
    expect(buyer.confirmedAt).toBeNull();
    expect(buyer.dailySubscribed).toBe(false);
    expect(accessOf(buyer)).toMatchObject({
      state: "subscription",
      live: true,
      ask: "none",
    });
    expect(
      accessFor(
        {
          access: "subscription",
          freeWeekEndsAt: null,
          subscriptionEndsAt: buyer?.subscriptionEndsAt ?? null,
        },
        periodEnd,
      ),
    ).toMatchObject({ state: "week_over", live: false });
  });

  it("an active subscription carries its period end", async () => {
    const end = new Date(now.getTime() + 365 * 86_400_000);
    expect(
      await deliver(
        {
          type: "subscription.active",
          data: {
            id: "sub-2",
            status: "active",
            product_id: YEARLY,
            customer: { email: "renew@example.com" },
            current_period_end: end.toISOString(),
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("renew@example.com");
    expect(buyer.access).toBe("subscription");
    expect(buyer.subscriptionEndsAt).toEqual(end);
    expect(accessOf(buyer).live).toBe(true);
  });

  it("a revoked subscription puts the reader one hour behind, signed in", async () => {
    expect(
      await deliver(
        {
          type: "subscription.revoked",
          data: {
            id: "sub-3",
            product_id: YEARLY,
            status: "canceled",
            customer: { email: "revoked@example.com" },
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("revoked@example.com");
    expect(buyer.access).toBe("subscription");
    expect(accessOf(buyer)).toMatchObject({
      state: "week_over",
      live: false,
      ask: "buy",
    });
  });

  it("a canceled subscription.updated after the revoke keeps the reader one hour behind", async () => {
    const endedAt = new Date(now.getTime() - 60_000);
    const periodEnd = new Date(now.getTime() + 20 * 86_400_000);
    const ended = {
      id: "sub-5",
      product_id: MONTHLY,
      status: "canceled",
      ended_at: endedAt.toISOString(),
      current_period_end: periodEnd.toISOString(),
      customer: { email: "late-update@example.com" },
    };
    await deliver(
      { type: "subscription.revoked", data: ended },
      { env: subscriptions },
    );
    expect(
      await deliver(
        { type: "subscription.updated", data: ended },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("late-update@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(endedAt);
    expect(accessOf(buyer)).toMatchObject({ state: "week_over", live: false });
  });

  it("an unpaid subscription ends access now, whatever its period end says", async () => {
    expect(
      await deliver(
        {
          type: "subscription.updated",
          data: {
            id: "sub-6",
            product_id: YEARLY,
            status: "unpaid",
            current_period_end: new Date(
              now.getTime() + 200 * 86_400_000,
            ).toISOString(),
            customer: { email: "unpaid@example.com" },
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("unpaid@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(now);
    expect(accessOf(buyer).live).toBe(false);
  });

  it("an incomplete subscription neither grants nor ends access", async () => {
    const end = new Date(now.getTime() + 30 * 86_400_000);
    await deliver(
      {
        type: "subscription.active",
        data: {
          id: "sub-7",
          status: "active",
          product_id: MONTHLY,
          customer: { email: "incomplete@example.com" },
          current_period_end: end.toISOString(),
        },
      },
      { env: subscriptions },
    );
    expect(
      await deliver(
        {
          type: "subscription.created",
          data: {
            id: "sub-7",
            status: "incomplete",
            product_id: MONTHLY,
            customer: { email: "incomplete@example.com" },
            current_period_end: end.toISOString(),
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("incomplete@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(end);
    expect(accessOf(buyer).live).toBe(true);
  });

  it("a subscription event never takes lifetime access away", async () => {
    await deliver(paid("both@example.com", { id: "order-both" }), {
      env: subscriptions,
    });
    expect(
      await deliver(
        {
          type: "subscription.revoked",
          data: {
            id: "sub-4",
            product_id: MONTHLY,
            customer: { email: "both@example.com" },
          },
        },
        { env: subscriptions },
      ),
    ).toBe(202);
    const buyer = await person("both@example.com");
    expect(buyer.access).toBe("lifetime");
    expect(accessFor(buyer, now).live).toBe(true);
  });

  it("a buyer whose free week expired is live after the webhook", async () => {
    await db.insert(schema.people).values({
      id: "late",
      email: "late@example.com",
      unsubscribeToken: "late-token",
      access: "free_week",
      freeWeekEndsAt: new Date(now.getTime() - 86_400_000),
      confirmedAt: new Date(now.getTime() - 8 * 86_400_000),
    });
    const cookie = await sessionCookie("late");
    const before = await sessionFor(cookie);
    expect(accessOf(before?.user).state).toBe("week_over");
    await deliver(paid("late@example.com", { id: "order-late" }));
    const after = await sessionFor(cookie);
    expect(after?.user.access).toBe("lifetime");
    expect(accessOf(after?.user)).toMatchObject({
      live: true,
      daysLeft: null,
      ask: "none",
    });
  });
});

const refunded = (
  email: string,
  {
    id = `order-${email}`,
    product = PRODUCT,
    status = "refunded",
    checkout = null,
  }: {
    id?: string;
    product?: string;
    status?: string;
    checkout?: string | null;
  } = {},
) => ({
  type: "order.refunded",
  data: {
    id,
    status,
    checkout_id: checkout,
    product_id: product,
    customer: { email },
  },
});

const PERIOD_START = new Date("2026-10-01T09:00:00Z");
const PERIOD_END = new Date("2026-11-01T09:00:00Z");
const PREVIOUS_ORDER_AT = new Date("2026-09-01T09:00:00Z");

const monthlyPeriod = (email: string) => ({
  id: `sub-${email}`,
  status: "active",
  product_id: MONTHLY,
  customer: { email },
  current_period_start: PERIOD_START.toISOString(),
  current_period_end: PERIOD_END.toISOString(),
});

const refundedPeriodOrder = (email: string, createdAt: Date) => ({
  type: "order.refunded",
  data: {
    id: `order-${createdAt.toISOString()}-${email}`,
    status: "refunded",
    created_at: createdAt.toISOString(),
    product_id: MONTHLY,
    customer: { email },
    subscription_id: `sub-${email}`,
    subscription: monthlyPeriod(email),
  },
});

describe("a refund or a chargeback", () => {
  it("a lifetime buyer refunded in full has no access after the webhook", async () => {
    await deliver(paid("refunded@example.com"));
    expect(await deliver(refunded("refunded@example.com"))).toBe(200);
    const buyer = await person("refunded@example.com");
    expect(accessOf(buyer)).toMatchObject({
      state: "week_over",
      live: false,
      ask: "buy",
    });
  });

  it("a lifetime buyer back through the thanks page before order.paid has no access after a full refund", async () => {
    await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c-return-first",
        status: "succeeded",
        customer_email: "return-first@example.com",
      }),
      checkoutId: "c-return-first",
      now,
    });
    expect(
      await deliver(
        paid("return-first@example.com", { id: "order-return-first" }),
      ),
    ).toBe(202);
    expect(
      await deliver(
        refunded("return-first@example.com", { id: "order-return-first" }),
      ),
    ).toBe(200);
    expect(accessOf(await person("return-first@example.com")).live).toBe(false);
  });

  it("a full refund matches the checkout of a buyer whose order.paid never landed", async () => {
    await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c-no-paid",
        status: "succeeded",
        customer_email: "no-paid@example.com",
      }),
      checkoutId: "c-no-paid",
      now,
    });
    expect(
      await deliver(
        refunded("no-paid@example.com", {
          id: "order-no-paid",
          checkout: "c-no-paid",
        }),
      ),
    ).toBe(200);
    expect(accessOf(await person("no-paid@example.com")).live).toBe(false);
  });

  it("the refunded buyer's next sign-in starts no free week", async () => {
    await deliver(paid("no-week@example.com"));
    await deliver(refunded("no-week@example.com"));
    const cookie = await sessionCookie(
      (await person("no-week@example.com")).id,
    );
    const session = await sessionFor(cookie);
    expect(accessOf(session?.user).live).toBe(false);
  });

  it("a partial refund leaves access", async () => {
    await deliver(paid("partial@example.com"));
    expect(
      await deliver(
        refunded("partial@example.com", { status: "partially_refunded" }),
      ),
    ).toBe(200);
    const buyer = await person("partial@example.com");
    expect(buyer.access).toBe("lifetime");
    expect(accessOf(buyer).live).toBe(true);
  });

  it("a full refund of another order leaves lifetime access", async () => {
    await deliver(paid("twice@example.com", { id: "order-first" }));
    expect(
      await deliver(refunded("twice@example.com", { id: "order-duplicate" })),
    ).toBe(200);
    expect((await person("twice@example.com")).access).toBe("lifetime");
  });

  it("a monthly order refunded in full ends the subscription now", async () => {
    await deliver(paid("monthly-refund@example.com", { product: MONTHLY }), {
      env: subscriptions,
    });
    expect(accessOf(await person("monthly-refund@example.com")).live).toBe(
      true,
    );
    expect(
      await deliver(
        refunded("monthly-refund@example.com", { product: MONTHLY }),
        { env: subscriptions },
      ),
    ).toBe(200);
    const buyer = await person("monthly-refund@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(now);
    expect(accessOf(buyer)).toMatchObject({ state: "week_over", live: false });
  });

  it("a full refund of an earlier period's order leaves the current period live", async () => {
    await deliver(
      {
        type: "subscription.active",
        data: monthlyPeriod("old-order@example.com"),
      },
      { env: subscriptions },
    );
    expect(
      await deliver(
        refundedPeriodOrder("old-order@example.com", PREVIOUS_ORDER_AT),
        { env: subscriptions },
      ),
    ).toBe(200);
    const buyer = await person("old-order@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(PERIOD_END);
    expect(accessOf(buyer).live).toBe(true);
  });

  it("a refunded period stays ended when the customer then cancels", async () => {
    await deliver(
      {
        type: "subscription.active",
        data: monthlyPeriod("then-cancel@example.com"),
      },
      { env: subscriptions },
    );
    await deliver(
      refundedPeriodOrder("then-cancel@example.com", PERIOD_START),
      {
        env: subscriptions,
      },
    );
    for (const type of ["subscription.canceled", "subscription.updated"])
      expect(
        await deliver(
          { type, data: monthlyPeriod("then-cancel@example.com") },
          { env: subscriptions },
        ),
      ).toBe(202);
    const buyer = await person("then-cancel@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(now);
    expect(accessOf(buyer).live).toBe(false);
  });

  it("the next paid period after a refund makes the subscriber live again", async () => {
    await deliver(
      {
        type: "subscription.active",
        data: monthlyPeriod("next-period@example.com"),
      },
      { env: subscriptions },
    );
    await deliver(
      refundedPeriodOrder("next-period@example.com", PERIOD_START),
      {
        env: subscriptions,
      },
    );
    const nextEnd = new Date(PERIOD_END.getTime() + 30 * 86_400_000);
    await deliver(
      {
        type: "subscription.cycled",
        data: {
          ...monthlyPeriod("next-period@example.com"),
          current_period_start: PERIOD_END.toISOString(),
          current_period_end: nextEnd.toISOString(),
        },
      },
      { env: subscriptions },
    );
    const buyer = await person("next-period@example.com");
    expect(buyer.subscriptionEndsAt).toEqual(nextEnd);
    expect(accessOf(buyer).live).toBe(true);
  });

  it("a refund.created or refund.updated changes nothing on its own", async () => {
    await deliver(paid("refund-event@example.com", { id: "order-re" }));
    for (const type of ["refund.created", "refund.updated"])
      expect(
        await deliver({
          type,
          data: { id: "refund-re", status: "succeeded", order_id: "order-re" },
        }),
      ).toBe(202);
    expect(accessOf(await person("refund-event@example.com")).live).toBe(true);
  });

  it("a buyer refunded and buying again is refunded on the new order too", async () => {
    await deliver(paid("again@example.com", { id: "order-a1" }));
    await deliver(refunded("again@example.com", { id: "order-a1" }));
    await deliver(paid("again@example.com", { id: "order-a2" }));
    expect(accessOf(await person("again@example.com")).live).toBe(true);
    await deliver(refunded("again@example.com", { id: "order-a2" }));
    expect(accessOf(await person("again@example.com")).live).toBe(false);
  });

  it("a refund with a bad signature changes nothing", async () => {
    await deliver(paid("forged@example.com"));
    expect(
      await deliver(refunded("forged@example.com"), { key: "wrong-key" }),
    ).toBe(403);
    expect((await person("forged@example.com")).access).toBe("lifetime");
  });
});

const revoked = (orderId: string | null) => ({
  type: "benefit_grant.revoked",
  data: {
    id: `grant-${orderId}`,
    is_revoked: true,
    order_id: orderId,
    subscription_id: null,
    customer: { email: "ignored@example.com" },
  },
});

const disputing = (
  statuses: Record<string, string[]> | Error,
  asked: string[] = [],
): Polar => ({
  ...fakePolar({}),
  disputes: async (orderId: string) => {
    asked.push(orderId);
    if (statuses instanceof Error) throw statuses;
    return (statuses[orderId] ?? []).map((status, i) => ({
      id: `dispute-${orderId}-${i}`,
      status,
      order_id: orderId,
    }));
  },
});

describe("a chargeback on a lifetime order", () => {
  it("a lost dispute ends the lifetime access of its order", async () => {
    await deliver(paid("lost@example.com", { id: "order-lost" }));
    const polar = disputing({ "order-lost": ["lost"] });
    expect(await deliver(revoked("order-lost"), { polar })).toBe(200);
    expect(accessOf(await person("lost@example.com"))).toMatchObject({
      state: "week_over",
      live: false,
      ask: "buy",
    });
  });

  it("a won dispute leaves lifetime access", async () => {
    await deliver(paid("won@example.com", { id: "order-won" }));
    const polar = disputing({ "order-won": ["won"] });
    expect(await deliver(revoked("order-won"), { polar })).toBe(202);
    expect((await person("won@example.com")).access).toBe("lifetime");
  });

  it("a lost dispute Polar answers for another order leaves lifetime access", async () => {
    await deliver(paid("other-order@example.com", { id: "order-mine" }));
    const polar: Polar = {
      ...fakePolar({}),
      disputes: async () => [
        { id: "d-other", status: "lost", order_id: "order-theirs" },
      ],
    };
    expect(await deliver(revoked("order-mine"), { polar })).toBe(202);
    expect((await person("other-order@example.com")).access).toBe("lifetime");
  });

  it("a revoke with no dispute, as when the benefit is deleted, leaves lifetime access", async () => {
    await deliver(paid("deleted@example.com", { id: "order-deleted" }));
    expect(
      await deliver(revoked("order-deleted"), { polar: disputing({}) }),
    ).toBe(202);
    expect((await person("deleted@example.com")).access).toBe("lifetime");
  });

  it("a revoke for an order no lifetime buyer holds asks Polar nothing", async () => {
    const asked: string[] = [];
    const polar = disputing({ "order-stranger": ["lost"] }, asked);
    expect(await deliver(revoked("order-stranger"), { polar })).toBe(202);
    expect(await deliver(revoked(null), { polar })).toBe(202);
    expect(asked).toEqual([]);
  });

  it("Polar down on the dispute lookup answers 503 and keeps access, so Polar retries", async () => {
    await deliver(paid("retry@example.com", { id: "order-retry" }));
    const polar = disputing(new PolarError("Polar GET /v1/disputes/: 403"));
    expect(await deliver(revoked("order-retry"), { polar })).toBe(503);
    expect((await person("retry@example.com")).access).toBe("lifetime");
  });

  it("a forged revoke changes nothing", async () => {
    await deliver(paid("forged-revoke@example.com", { id: "order-fr" }));
    const polar = disputing({ "order-fr": ["lost"] });
    expect(
      await deliver(revoked("order-fr"), { polar, key: "wrong-key" }),
    ).toBe(403);
    expect((await person("forged-revoke@example.com")).access).toBe("lifetime");
  });
});

describe("the signature check", () => {
  const sign = (key: Buffer | string, payload: string) =>
    createHmac("sha256", key).update(payload).digest("base64");
  const key = Buffer.from(SECRET.slice(6), "base64");
  const ts = String(Math.floor(now.getTime() / 1000));

  it("accepts any v1 signature in a space-separated list", () => {
    expect(
      validSignature({
        body: "{}",
        id: "m",
        timestamp: ts,
        signature: `v1,nope v1,${sign(key, `m.${ts}.{}`)}`,
        secret: SECRET,
        now,
      }),
    ).toBe(true);
  });

  it("refuses when the secret or a header is missing", () => {
    const signature = `v1,${sign(key, `m.${ts}.{}`)}`;
    const base = { body: "{}", id: "m", timestamp: ts, signature, now };
    expect(validSignature({ ...base, secret: undefined })).toBe(false);
    expect(validSignature({ ...base, secret: SECRET, id: null })).toBe(false);
    expect(validSignature({ ...base, secret: SECRET, signature: null })).toBe(
      false,
    );
    expect(
      validSignature({
        ...base,
        secret: SECRET,
        signature: signature.slice(1),
      }),
    ).toBe(false);
  });
});

describe("the purchase flow", () => {
  it("/buy without Polar settings goes back to the landing page", async () => {
    const result = await startCheckout({
      plan: "monthly",
      env: {},
      polar: fakePolar({}),
      baseURL,
    });
    expect(result).toEqual({
      to: "/",
      alert: "Checkout is not open yet.",
      checkoutId: null,
    });
  });

  it("/buy opens Polar checkout with the browser's email filled in", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const polar = createPolar(SANDBOX, async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return Response.json({
        id: "cx",
        url: "https://sandbox.polar.sh/checkout/x",
      });
    });
    const result = await startCheckout({
      plan: "monthly",
      env: SANDBOX,
      polar,
      baseURL,
      email: "me@example.com",
    });
    expect(result.to).toBe("https://sandbox.polar.sh/checkout/x");
    expect(result.checkoutId).toBe("cx");
    expect(calls[0].url).toBe("https://sandbox-api.polar.sh/v1/checkouts/");
    expect(calls[0].body).toEqual({
      products: ["p"],
      success_url: `${baseURL}/bought?checkout_id={CHECKOUT_ID}`,
      return_url: `${baseURL}/`,
      customer_email: "me@example.com",
    });
  });

  it("the checkout carries the visitor our counter counted", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const polar = createPolar(SANDBOX, async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return Response.json({
        id: "cx",
        url: "https://sandbox.polar.sh/checkout/x",
      });
    });
    await startCheckout({
      plan: "monthly",
      env: SANDBOX,
      polar,
      baseURL,
      metadata: { analytics_visitor_id: "v-1" },
    });
    expect(calls[0].body.metadata).toEqual({ analytics_visitor_id: "v-1" });
  });

  it("a checkout with no ids sends Polar no metadata field", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const polar = createPolar(SANDBOX, async (url, init) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return Response.json({
        id: "cx",
        url: "https://sandbox.polar.sh/checkout/x",
      });
    });
    await startCheckout({
      plan: "monthly",
      env: SANDBOX,
      polar,
      baseURL,
      metadata: {},
    });
    expect(calls[0].body).toEqual({
      products: ["p"],
      success_url: `${baseURL}/bought?checkout_id={CHECKOUT_ID}`,
      return_url: `${baseURL}/`,
    });
    expect("metadata" in calls[0].body).toBe(false);
  });

  it("/buy with Polar down goes back to the landing page", async () => {
    const polar = createPolar(
      SANDBOX,
      async () => new Response("", { status: 500 }),
    );
    const result = await startCheckout({
      plan: "monthly",
      env: SANDBOX,
      polar,
      baseURL,
    });
    expect(result).toEqual({
      to: "/",
      alert: "Checkout is down for a moment. Try again shortly.",
      checkoutId: null,
    });
  });

  it("each plan opens the checkout for its own product", async () => {
    const opened: unknown[] = [];
    const polar = createPolar(
      {
        ...subscriptions,
        POLAR_SANDBOX: "1",
        POLAR_SANDBOX_TOKEN: "sandbox-token",
      },
      async (_url, init) => {
        opened.push(JSON.parse(String(init?.body)).products);
        return Response.json({
          id: "cx",
          url: "https://sandbox.polar.sh/checkout/x",
        });
      },
    );
    for (const plan of PLANS) {
      const result = await startCheckout({
        env: subscriptions,
        polar,
        baseURL,
        plan,
      });
      expect(result.checkoutId).toBe("cx");
    }
    expect(opened).toEqual([[MONTHLY], [YEARLY]]);
  });

  it("back from a monthly checkout, the buyer is live until the period ends", async () => {
    const confirmed = await confirmCheckout({
      db,
      env: subscriptions,
      polar: fakePolar({
        id: "c-sub",
        status: "succeeded",
        customer_email: "sub-back@example.com",
        product_id: MONTHLY,
      }),
      checkoutId: "c-sub",
      now,
    });
    expect(confirmed?.buyer.access).toBe("subscription");
    expect(confirmed?.buyer.confirmedAt).toBeNull();
    expect(confirmed?.buyer.dailySubscribed).toBe(false);
    expect(accessOf(confirmed?.buyer).live).toBe(true);
  });

  it("a succeeded checkout for a product that is not ours grants nothing", async () => {
    const confirmed = await confirmCheckout({
      db,
      env: subscriptions,
      polar: fakePolar({
        id: "c-other",
        status: "succeeded",
        customer_email: "someone-else@example.com",
        product_id: "prod-someone-else",
      }),
      checkoutId: "c-other",
      now,
    });
    expect(confirmed).toBeNull();
    expect(await count("someone-else@example.com")).toBe(0);
  });

  it("back from a paid checkout, the buyer has lifetime access", async () => {
    const confirmed = await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c1",
        status: "succeeded",
        customer_email: "paid@example.com",
        order_id: "o1",
      }),
      checkoutId: "c1",
      now,
    });
    const buyer = confirmed?.buyer;
    expect(confirmed?.checkout.id).toBe("c1");
    expect(buyer?.access).toBe("lifetime");
    expect(buyer?.confirmedAt).toBeNull();
    expect(buyer?.emailVerified).toBe(false);
    expect(buyer?.dailySubscribed).toBe(false);
    const session = await sessionFor(await sessionCookie(buyer?.id ?? ""));
    expect(session?.user.email).toBe("paid@example.com");
    expect(accessOf(session?.user).state).toBe("lifetime");
  });

  it("the checkout return writes the free-week row this browser already has", async () => {
    await db.insert(schema.people).values({
      id: "week",
      email: "week-buyer@example.com",
      unsubscribeToken: "week-token",
      access: "free_week",
      freeWeekEndsAt: new Date(now.getTime() + 86_400_000),
      confirmedAt: now,
    });
    await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c3",
        status: "succeeded",
        customer_email: "week-buyer@example.com",
        order_id: "o3",
      }),
      checkoutId: "c3",
      now,
    });
    expect(await count("week-buyer@example.com")).toBe(1);
    const week = await person("week-buyer@example.com");
    expect(week.access).toBe("lifetime");
    expect(week.polarOrderId).toBe("o3");
  });

  it("a paid checkout with no order id keeps the checkout id", async () => {
    const confirmed = await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c4",
        status: "succeeded",
        customer_email: "no-order@example.com",
      }),
      checkoutId: "c4",
      now,
    });
    expect(confirmed?.buyer.polarOrderId).toBe("checkout:c4");
  });

  it("an unpaid checkout id buys nothing", async () => {
    const buyer = await confirmCheckout({
      db,
      env,
      polar: fakePolar({
        id: "c2",
        status: "open",
        customer_email: "x2@example.com",
      }),
      checkoutId: "c2",
      now,
    });
    expect(buyer).toBeNull();
    expect(await count("x2@example.com")).toBe(0);
  });

  it("a Polar error on the return buys nothing", async () => {
    const buyer = await confirmCheckout({
      db,
      env,
      polar: fakePolar(new PolarError("Polar GET /v1/checkouts/c5: 404")),
      checkoutId: "c5",
      now,
    });
    expect(buyer).toBeNull();
  });

  it("the buyer sign-in is not reachable over HTTP", async () => {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/buyer-session`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ personId: "week" }),
      }),
    );
    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("the product ids fall back to situations.yml, the lifetime product included", () => {
    expect(polarProductIds({})).toEqual({
      monthly: "addaa5ba-b32b-4507-b723-b9dea872184a",
      yearly: "0ea7492c-ed0f-4726-a141-3ecffd855d8b",
      lifetime: "1bfac423-51cb-4e01-924a-9142c26ed861",
    });
    expect(polarProductId({}, "monthly")).toBe(
      "addaa5ba-b32b-4507-b723-b9dea872184a",
    );
  });

  it("maps a product back to its plan, and an unknown one to none", () => {
    expect(planForProduct(subscriptions, MONTHLY)).toBe("monthly");
    expect(planForProduct(subscriptions, YEARLY)).toBe("yearly");
    expect(planForProduct(subscriptions, PRODUCT)).toBe("lifetime");
    expect(planForProduct(subscriptions, "prod-someone-else")).toBeNull();
    expect(planForProduct(subscriptions, null)).toBeNull();
  });

  it("the sandbox never falls back to the product in situations.yml", () => {
    expect(polarProductId({ POLAR_SANDBOX: "1" })).toBeUndefined();
    expect(
      polarConfigured({ POLAR_ACCESS_TOKEN: "t", POLAR_SANDBOX: "1" }),
    ).toBe(false);
    expect(
      polarProductId(
        {
          POLAR_PRODUCT_ID_MONTHLY: "sandbox-monthly",
          POLAR_SANDBOX: "1",
        },
        "monthly",
      ),
    ).toBe("sandbox-monthly");
  });

  it("a sandbox run reads POLAR_SANDBOX_TOKEN and a live run POLAR_ACCESS_TOKEN", () => {
    expect(
      polarConfigured({
        POLAR_SANDBOX: "1",
        POLAR_ACCESS_TOKEN: "live",
        POLAR_PRODUCT_ID: "p",
      }),
    ).toBe(false);
    expect(
      polarConfigured({
        POLAR_SANDBOX: "1",
        POLAR_SANDBOX_TOKEN: "sandbox",
        POLAR_PRODUCT_ID_MONTHLY: "p",
      }),
    ).toBe(true);
    expect(
      polarConfigured({ POLAR_ACCESS_TOKEN: "live", POLAR_PRODUCT_ID: "p" }),
    ).toBe(true);
    expect(
      polarConfigured({
        POLAR_SANDBOX_TOKEN: "sandbox",
        POLAR_PRODUCT_ID: "p",
      }),
    ).toBe(false);
  });

  it("the dispute lookup asks for the order's disputes and answers their items", async () => {
    const urls: string[] = [];
    const polar = createPolar(
      { POLAR_ACCESS_TOKEN: "live", POLAR_PRODUCT_ID: "p" },
      async (url: string) => {
        urls.push(String(url));
        return Response.json({
          items: [{ id: "d1", status: "lost", order_id: "o 1" }],
        });
      },
    );
    expect(await polar.disputes("o 1")).toEqual([
      { id: "d1", status: "lost", order_id: "o 1" },
    ]);
    expect(urls).toEqual(["https://api.polar.sh/v1/disputes/?order_id=o%201"]);
  });

  it("each mode sends its own token to its own Polar host", async () => {
    const calls: { url: string; authorization: string | null }[] = [];
    const record =
      () =>
      async (url: string, init?: RequestInit): Promise<Response> => {
        calls.push({
          url: String(url),
          authorization: new Headers(init?.headers).get("Authorization"),
        });
        return Response.json({
          id: "cx",
          url: "https://sandbox.polar.sh/checkout/x",
        });
      };
    const sandboxPolar = createPolar(
      {
        POLAR_SANDBOX: "1",
        POLAR_SANDBOX_TOKEN: "sandbox",
        POLAR_ACCESS_TOKEN: "live",
        POLAR_PRODUCT_ID: "p",
      },
      record(),
    );
    await sandboxPolar.checkout("cx");
    const live = createPolar(
      { POLAR_ACCESS_TOKEN: "live", POLAR_PRODUCT_ID: "p" },
      record(),
    );
    await live.checkout("cx");
    expect(calls).toEqual([
      {
        url: "https://sandbox-api.polar.sh/v1/checkouts/cx",
        authorization: "Bearer sandbox",
      },
      {
        url: "https://api.polar.sh/v1/checkouts/cx",
        authorization: "Bearer live",
      },
    ]);
  });
});
