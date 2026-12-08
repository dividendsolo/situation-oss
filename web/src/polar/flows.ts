import { type PaymentPost, paymentPoster } from "@/analytics/payment";
import type { AnyDatabase } from "@/db/database";
import {
  appendQuietly,
  type RollbackLog,
  silentRollbackLog,
} from "@/rollback/log";
import { CHECKOUT_CLOSED, CHECKOUT_DOWN } from "./alerts";
import {
  buy,
  checkoutPlaceholder,
  endLifetime,
  endRefundedPeriod,
  lifetimeOrder,
  setSubscription,
} from "./buy";
import { type Plan, periodEndFor } from "./plans";
import {
  createPolar,
  type Polar,
  type PolarEnv,
  PolarError,
  planForProduct,
  polarConfigured,
  validSignature,
} from "./polar";

const log = (error: unknown) =>
  console.error(`[polar] ${(error as Error).message}`);

export async function startCheckout({
  env,
  polar,
  baseURL,
  plan,
  email,
  metadata,
}: {
  env: PolarEnv;
  polar: Polar;
  baseURL: string;
  plan: Plan;
  email?: string | null;
  metadata?: Record<string, string>;
}) {
  if (!polarConfigured(env, plan))
    return { to: "/", alert: CHECKOUT_CLOSED, checkoutId: null };
  try {
    const { url: to, id: checkoutId } = await polar.createCheckout({
      plan,
      email,
      successUrl: `${baseURL}/bought?checkout_id={CHECKOUT_ID}`,
      returnUrl: `${baseURL}/`,
      metadata,
    });
    return { to, alert: null, checkoutId };
  } catch (error) {
    if (!(error instanceof PolarError)) throw error;
    log(error);
    return {
      to: "/",
      alert: CHECKOUT_DOWN,
      checkoutId: null,
    };
  }
}

export async function confirmCheckout({
  db,
  env,
  polar,
  checkoutId,
  now,
}: {
  db: AnyDatabase;
  env: PolarEnv;
  polar: Polar;
  checkoutId: string;
  now: Date;
}) {
  try {
    const checkout = await polar.checkout(checkoutId);
    if (checkout.status !== "succeeded" || !checkout.customer_email)
      return null;
    const plan = planForProduct(env, checkout.product_id);
    if (!plan) return null;
    const email = checkout.customer_email;
    const buyer =
      plan === "lifetime"
        ? await buy(db, {
            email,
            orderId: checkout.order_id || checkoutPlaceholder(checkout.id),
            now,
          })
        : await setSubscription(db, {
            email,
            endsAt: periodEndFor(plan, now),
            now,
          });
    return { buyer, checkout };
  } catch (error) {
    if (!(error instanceof PolarError)) throw error;
    log(error);
    return null;
  }
}

type PolarSubscription = {
  id?: string;
  status?: string;
  current_period_start?: string | null;
  current_period_end?: string | null;
  ended_at?: string | null;
  product_id?: string | null;
  product?: { id?: string } | null;
  customer?: { email?: string } | null;
};

type PolarEvent = {
  type?: string;
  data?: PolarSubscription & {
    id?: string;
    order_id?: string | null;
    checkout_id?: string | null;
    created_at?: string | null;
    total_amount?: number | null;
    currency?: string | null;
    billing_reason?: string | null;
    metadata?: Record<string, unknown> | null;
    subscription?: PolarSubscription | null;
  };
};

const GRANTS = new Set([
  "subscription.active",
  "subscription.created",
  "subscription.updated",
  "subscription.uncanceled",
  "subscription.cycled",
  "subscription.canceled",
  "subscription.resumed",
]);

const dateOf = (value: string | null | undefined) => {
  const at = Date.parse(value ?? "");
  return Number.isFinite(at) ? new Date(at) : null;
};

const emailOf = (subscription: PolarSubscription | null | undefined) =>
  subscription?.customer?.email?.trim() || null;

const planOfEvent = (env: PolarEnv, subscription: PolarSubscription | null) =>
  planForProduct(env, subscription?.product_id ?? subscription?.product?.id);

async function paidOrder(
  db: AnyDatabase,
  env: PolarEnv,
  data: PolarEvent["data"] | null,
  now: Date,
  postPayment: PaymentPost,
) {
  const email = data?.customer?.email?.trim();
  const plan = planOfEvent(env, data ?? null);
  if (!email || !plan) return 202;
  try {
    if (plan === "lifetime") {
      await buy(db, { email, orderId: data?.id ?? null, now });
    } else {
      await setSubscription(db, {
        email,
        endsAt: subscriptionEnd(data?.subscription, plan, now),
        periodStart: dateOf(data?.subscription?.current_period_start),
        now,
      });
    }
  } finally {
    await postPayment(data);
  }
  return 202;
}

const subscriptionEnd = (
  subscription: PolarSubscription | null | undefined,
  plan: Plan,
  now: Date,
) => dateOf(subscription?.current_period_end) ?? periodEndFor(plan, now);

const RUNNING = new Set(["active", "trialing", "past_due"]);
const ENDED = new Set(["canceled", "unpaid", "incomplete_expired"]);

const endOf = (
  subscription: PolarSubscription | null | undefined,
  plan: Plan,
  now: Date,
) => {
  const endedAt = dateOf(subscription?.ended_at);
  if (endedAt) return endedAt;
  const status = subscription?.status;
  if (status && ENDED.has(status)) return now;
  if (status && !RUNNING.has(status)) return null;
  return subscriptionEnd(subscription, plan, now);
};

async function syncSubscription(
  db: AnyDatabase,
  env: PolarEnv,
  data: PolarEvent["data"] | null,
  now: Date,
  ended = false,
) {
  const email = emailOf(data);
  const plan = planOfEvent(env, data ?? null);
  if (!email || !plan || plan === "lifetime") return 202;
  const endsAt = ended
    ? (dateOf(data?.ended_at) ?? now)
    : endOf(data, plan, now);
  if (endsAt)
    await setSubscription(db, {
      email,
      endsAt,
      periodStart: dateOf(data?.current_period_start),
      now,
    });
  return 202;
}

async function refundedOrder(
  db: AnyDatabase,
  env: PolarEnv,
  data: PolarEvent["data"] | null,
  now: Date,
) {
  if (data?.status !== "refunded") return 200;
  const plan = planOfEvent(env, data);
  const email = emailOf(data);
  if (plan === "lifetime" && data.id)
    await endLifetime(db, {
      orderId: data.id,
      checkoutId: data.checkout_id,
      now,
    });
  else if (plan && email) {
    const periodStart = refundedPeriodStart(data, now);
    if (periodStart) await endRefundedPeriod(db, { email, periodStart, now });
  }
  return 200;
}

const PERIOD_START_SLACK_MS = 60 * 60 * 1000;

const refundedPeriodStart = (data: PolarEvent["data"], now: Date) => {
  const periodStart = dateOf(data?.subscription?.current_period_start);
  const orderedAt = dateOf(data?.created_at);
  if (
    periodStart &&
    orderedAt &&
    orderedAt.getTime() < periodStart.getTime() - PERIOD_START_SLACK_MS
  )
    return null;
  return periodStart ?? orderedAt ?? now;
};

async function revokedGrant(
  db: AnyDatabase,
  polar: Polar,
  data: PolarEvent["data"] | null,
  now: Date,
) {
  const orderId = data?.order_id;
  if (!orderId || !(await lifetimeOrder(db, orderId))) return 202;
  try {
    const disputes = await polar.disputes(orderId);
    const lost = disputes.some(
      (dispute) => dispute.order_id === orderId && dispute.status === "lost",
    );
    if (!lost) return 202;
  } catch (error) {
    if (!(error instanceof PolarError)) throw error;
    log(error);
    return 503;
  }
  await endLifetime(db, { orderId, now });
  return 200;
}

export async function receiveWebhook({
  db,
  env,
  polar = createPolar(env),
  postPayment = paymentPoster(env),
  body,
  headers,
  now,
  rollbackLog = silentRollbackLog,
}: {
  db: AnyDatabase;
  env: PolarEnv;
  polar?: Polar;
  postPayment?: PaymentPost;
  body: string;
  headers: Headers;
  now: Date;
  rollbackLog?: RollbackLog;
}) {
  const ok = validSignature({
    body,
    id: headers.get("webhook-id"),
    timestamp: headers.get("webhook-timestamp"),
    signature: headers.get("webhook-signature"),
    secret: env.POLAR_WEBHOOK_SECRET,
    now,
  });
  if (!ok) return 403;
  let event: PolarEvent;
  try {
    event = JSON.parse(body);
  } catch {
    return 400;
  }
  const type = event?.type ?? "";
  const data = event?.data ?? null;
  if (type === "order.paid" && !data) return 400;
  await appendQuietly(rollbackLog, {
    kind: "polar_webhook",
    at: now.toISOString(),
    type,
    email: data?.customer?.email?.trim() ?? null,
    orderId: data?.id ?? null,
    productId: data?.product_id ?? data?.product?.id ?? null,
  });
  if (type === "order.paid")
    return await paidOrder(db, env, data, now, postPayment);
  if (GRANTS.has(type)) return await syncSubscription(db, env, data, now);
  if (type === "subscription.revoked")
    return await syncSubscription(db, env, data, now, true);
  if (type === "order.refunded") return await refundedOrder(db, env, data, now);
  if (type === "benefit_grant.revoked")
    return await revokedGrant(db, polar, data, now);
  return 202;
}
