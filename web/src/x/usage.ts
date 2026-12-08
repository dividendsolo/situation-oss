import type { AnyDatabase } from "@/db/database";
import type { XClient } from "./client";
import { wireState, writeState } from "./state";

export const POST_READ_USD = 0.005;

export type XUsage = {
  posts: number;
  cap: number;
  resetDay: number;
  checkedAt: Date;
};

type UsageAnswer = {
  data?: {
    project_usage?: string | number;
    project_cap?: string | number;
    cap_reset_day?: string | number;
  };
};

const counted = (value: string | number | undefined) =>
  value === undefined || value === "" ? Number.NaN : Number(value);

export async function refreshUsage(
  db: AnyDatabase,
  client: XClient,
  now: Date,
): Promise<XUsage | null> {
  const data = (await client.get<UsageAnswer>("/usage/tweets"))?.data;
  const posts = counted(data?.project_usage);
  const cap = counted(data?.project_cap);
  const resetDay = counted(data?.cap_reset_day);
  if (![posts, cap, resetDay].every(Number.isFinite)) return readUsage(db);
  await writeState(db, {
    usagePosts: posts,
    usageCap: cap,
    usageResetDay: resetDay,
    usageCheckedAt: now,
  });
  return { posts, cap, resetDay, checkedAt: now };
}

export async function readUsage(db: AnyDatabase): Promise<XUsage | null> {
  const row = await wireState(db);
  if (
    row?.usagePosts == null ||
    row.usageCap == null ||
    row.usageResetDay == null ||
    !row.usageCheckedAt
  )
    return null;
  return {
    posts: row.usagePosts,
    cap: row.usageCap,
    resetDay: row.usageResetDay,
    checkedAt: row.usageCheckedAt,
  };
}

export function nextReset(from: Date, resetDay: number) {
  const on = (month: number) =>
    new Date(Date.UTC(from.getUTCFullYear(), month, resetDay));
  const thisMonth = on(from.getUTCMonth());
  return thisMonth > from ? thisMonth : on(from.getUTCMonth() + 1);
}

export function pausedUntil(
  usage: XUsage | null,
  monthlyBudgetUsd: number | null,
  now: Date,
): Date | null {
  if (!usage || nextReset(usage.checkedAt, usage.resetDay) <= now) return null;
  const overBudget =
    monthlyBudgetUsd !== null &&
    usage.posts * POST_READ_USD >= monthlyBudgetUsd;
  return usage.posts >= usage.cap || overBudget
    ? nextReset(now, usage.resetDay)
    : null;
}
