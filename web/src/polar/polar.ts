import { createHmac, timingSafeEqual } from "node:crypto";
import { loadPolarProductIds } from "@/config/situations";
import {
  DEFAULT_PLAN,
  type Plan,
  PRODUCT_PLANS,
  type ProductPlan,
} from "./plans";

export type PolarEnv = Record<string, string | undefined>;

export class PolarError extends Error {}

export type Dispute = {
  id: string;
  status: string;
  order_id: string;
};

export type Checkout = {
  id: string;
  status?: string;
  customer_email?: string | null;
  order_id?: string | null;
  product_id?: string | null;
  subscription_id?: string | null;
  created_at?: string | null;
  url?: string;
};

const PRODUCT_ENV: Record<ProductPlan, string> = {
  monthly: "POLAR_PRODUCT_ID_MONTHLY",
  yearly: "POLAR_PRODUCT_ID_YEARLY",
  lifetime: "POLAR_PRODUCT_ID",
};

export function polarProductIds(
  env: PolarEnv,
): Partial<Record<ProductPlan, string>> {
  const written = env.POLAR_SANDBOX ? {} : loadPolarProductIds();
  const ids: Partial<Record<ProductPlan, string>> = {};
  for (const plan of PRODUCT_PLANS) {
    const id = env[PRODUCT_ENV[plan]] || written[plan];
    if (id) ids[plan] = id;
  }
  return ids;
}

export function polarProductId(
  env: PolarEnv,
  plan: ProductPlan = DEFAULT_PLAN,
) {
  return polarProductIds(env)[plan];
}

export function planForProduct(
  env: PolarEnv,
  productId: string | null | undefined,
): ProductPlan | null {
  if (!productId) return null;
  const ids = polarProductIds(env);
  return PRODUCT_PLANS.find((plan) => ids[plan] === productId) ?? null;
}

export function polarToken(env: PolarEnv) {
  return env.POLAR_SANDBOX ? env.POLAR_SANDBOX_TOKEN : env.POLAR_ACCESS_TOKEN;
}

export function polarConfigured(
  env: PolarEnv,
  plan: ProductPlan = DEFAULT_PLAN,
) {
  return Boolean(polarToken(env) && polarProductId(env, plan));
}

export function polarApi(env: PolarEnv) {
  return env.POLAR_SANDBOX
    ? "https://sandbox-api.polar.sh"
    : "https://api.polar.sh";
}

export function createPolar(
  env: PolarEnv,
  fetcher: (url: string, init?: RequestInit) => Promise<Response> = fetch,
) {
  const request = async (
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ) => {
    let res: Response;
    try {
      res = await fetcher(polarApi(env) + path, {
        method,
        headers: {
          Authorization: `Bearer ${polarToken(env) ?? ""}`,
          "Content-Type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new PolarError(
        `Polar ${method} ${path}: ${(error as Error).message}`,
      );
    }
    if (!res.ok) throw new PolarError(`Polar ${method} ${path}: ${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new PolarError(`Polar ${method} ${path}: bad JSON`);
    }
  };

  return {
    async createCheckout({
      plan,
      email,
      successUrl,
      returnUrl,
      metadata,
    }: {
      plan: Plan;
      email?: string | null;
      successUrl: string;
      returnUrl: string;
      metadata?: Record<string, string>;
    }): Promise<{ id: string; url: string }> {
      const body: Record<string, unknown> = {
        products: [polarProductId(env, plan)],
        success_url: successUrl,
        return_url: returnUrl,
      };
      if (email) body.customer_email = email;
      if (metadata && Object.keys(metadata).length > 0)
        body.metadata = metadata;
      const checkout = await request("POST", "/v1/checkouts/", body);
      if (typeof checkout?.url !== "string" || typeof checkout?.id !== "string")
        throw new PolarError("Polar POST /v1/checkouts/: no id or url");
      return { id: checkout.id, url: checkout.url };
    },
    async checkout(id: string): Promise<Checkout> {
      return request("GET", `/v1/checkouts/${encodeURIComponent(id)}`);
    },
    async disputes(orderId: string): Promise<Dispute[]> {
      const page = await request(
        "GET",
        `/v1/disputes/?order_id=${encodeURIComponent(orderId)}`,
      );
      return Array.isArray(page?.items) ? page.items : [];
    },
  };
}

export type Polar = ReturnType<typeof createPolar>;

const leadingInteger = (value: string) => {
  const match = value.trim().match(/^[+-]?\d+/);
  return match ? Number(match[0]) : 0;
};

const sameString = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export function validSignature({
  body,
  id,
  timestamp,
  signature,
  secret,
  now,
}: {
  body: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  secret: string | undefined;
  now: Date;
}) {
  if (!secret || !id || !timestamp || !signature) return false;
  if (
    Math.abs(Math.floor(now.getTime() / 1000) - leadingInteger(timestamp)) > 300
  )
    return false;
  const payload = `${id}.${timestamp}.${body}`;
  const encoded = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = Buffer.from(encoded, "base64");
  const expected = createHmac("sha256", key).update(payload).digest("base64");
  const sent = signature.split(" ").flatMap((part) => {
    const comma = part.indexOf(",");
    if (comma < 0) return [];
    return part.slice(0, comma) === "v1" ? [part.slice(comma + 1)] : [];
  });
  return sent.some((sig) => sameString(sig, expected));
}
