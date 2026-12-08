import { z } from "zod";
import type { Env } from "@/config/env";
import { COLLECTOR_ORIGIN } from "./first-party";
import { TRACKER_SITE } from "./tracker";
import { isVisitorId, VISITOR_METADATA_KEY } from "./visitor";

export const ANALYTICS_PAYMENTS_URL = `${COLLECTOR_ORIGIN}/api/payments`;

export const ANALYTICS_PAYMENT_PROVIDER = "polar";

export const PAYMENT_TIMEOUT_MS = 2000;

const MAX_AMOUNT = 100_000_000;

const MAX_TRANSACTION_ID = 255;

const orderSchema = z.object({
  id: z.string().min(1).max(MAX_TRANSACTION_ID),
  currency: z.string().regex(/^[A-Za-z]{3}$/),
  total_amount: z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT),
  created_at: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type AnalyticsPayment = {
  site: string;
  provider: string;
  transaction_id: string;
  amount: number;
  currency: string;
  visitor?: string;
  paid_at?: string;
};

const visitorOf = (
  metadata: Record<string, unknown> | undefined,
): string | undefined => {
  const value = metadata?.[VISITOR_METADATA_KEY];
  return isVisitorId(value) ? value : undefined;
};

const paidAtOf = (createdAt: string | undefined): string | undefined => {
  if (!createdAt) return undefined;
  const at = new Date(createdAt);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
};

export function paymentFromOrder(order: unknown): AnalyticsPayment | null {
  const parsed = orderSchema.safeParse(order);
  if (!parsed.success) return null;
  const visitor = visitorOf(parsed.data.metadata);
  const paidAt = paidAtOf(parsed.data.created_at);
  return {
    site: TRACKER_SITE,
    provider: ANALYTICS_PAYMENT_PROVIDER,
    transaction_id: parsed.data.id,
    amount: parsed.data.total_amount,
    currency: parsed.data.currency.toLowerCase(),
    ...(visitor ? { visitor } : {}),
    ...(paidAt ? { paid_at: paidAt } : {}),
  };
}

export type PaymentPost = (order: unknown) => Promise<boolean>;

export function paymentPoster(
  env: Env = process.env,
  fetcher: typeof fetch = fetch,
): PaymentPost {
  return async (order) => {
    const token = env.PAYMENTS_TOKEN;
    if (!token) {
      console.error("[analytics] PAYMENTS_TOKEN is not set");
      return false;
    }
    const payment = paymentFromOrder(order);
    if (!payment) {
      console.error("[analytics] the paid order is no payment this site sends");
      return false;
    }
    try {
      const response = await fetcher(ANALYTICS_PAYMENTS_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(payment),
        signal: AbortSignal.timeout(PAYMENT_TIMEOUT_MS),
      });
      if (!response.ok) {
        console.error(
          `[analytics] the payment was refused: ${response.status} for ${payment.transaction_id}`,
        );
        return false;
      }
      return true;
    } catch (error) {
      console.error(
        `[analytics] the payment post failed: ${(error as Error).message}`,
      );
      return false;
    }
  };
}
