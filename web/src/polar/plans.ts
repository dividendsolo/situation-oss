export const PLANS = ["monthly", "yearly"] as const;

export type Plan = (typeof PLANS)[number];

export const LIFETIME_PLAN = "lifetime";

export type ProductPlan = Plan | typeof LIFETIME_PLAN;

export const PRODUCT_PLANS: readonly ProductPlan[] = [...PLANS, LIFETIME_PLAN];

export const planOf = (value: string | null | undefined): Plan | null =>
  PLANS.find((plan) => plan === value) ?? null;

export const DEFAULT_PLAN: Plan = "monthly";

export const PLAN_LABEL: Record<ProductPlan, string> = {
  monthly: "Monthly",
  yearly: "Yearly",
  lifetime: "Lifetime",
};

export const PLAN_AMOUNT_USD: Record<Plan, number> = {
  monthly: 5,
  yearly: 50,
};

export const PLAN_PRICE: Record<Plan, string> = {
  monthly: `$${PLAN_AMOUNT_USD.monthly} a month`,
  yearly: `$${PLAN_AMOUNT_USD.yearly} a year`,
};

export const periodEndFor = (plan: Plan, from: Date) => {
  const end = new Date(from.getTime());
  if (plan === "monthly") end.setUTCMonth(end.getUTCMonth() + 1);
  if (plan === "yearly") end.setUTCFullYear(end.getUTCFullYear() + 1);
  return end;
};
