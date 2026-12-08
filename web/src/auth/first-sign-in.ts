import { and, eq } from "drizzle-orm";
import { FREE_WEEK_MS } from "@/access/access";
import { attributionOf, type FirstTouch } from "@/analytics/acquisition";
import {
  type FirstSignInGoal,
  FREE_TRIAL,
  NEWSLETTER,
} from "@/analytics/goals";
import type { AnyDatabase } from "@/db/database";
import { accounts, people } from "@/db/schema";

export const CONFIRM_EMAIL_PATH = "/verify-email";

const goalFor = (path: string | undefined): FirstSignInGoal =>
  path === CONFIRM_EMAIL_PATH ? NEWSLETTER : FREE_TRIAL;

export async function recordSignIn(
  db: AnyDatabase,
  personId: string,
  now: Date,
  {
    provedPassword,
    path,
    firstTouch,
  }: { provedPassword: boolean; path?: string; firstTouch?: FirstTouch | null },
): Promise<FirstSignInGoal | null> {
  const [person] = await db
    .select()
    .from(people)
    .where(eq(people.id, personId));
  if (!person) return null;
  const firstSignIn = person.access === "none";
  const unconfirmed = !person.confirmedAt;
  await db
    .update(people)
    .set({
      signedInAt: now,
      ...(firstSignIn && {
        access: "free_week" as const,
        freeWeekEndsAt: new Date(now.getTime() + FREE_WEEK_MS),
        ...(firstTouch ? attributionOf(firstTouch) : {}),
      }),
      ...((firstSignIn || unconfirmed) && {
        confirmedAt: person.confirmedAt ?? now,
        dailySubscribed: person.unsubscribedAt ? person.dailySubscribed : true,
      }),
      updatedAt: now,
    })
    .where(eq(people.id, personId));
  if (unconfirmed && !provedPassword) {
    await db
      .delete(accounts)
      .where(
        and(
          eq(accounts.userId, personId),
          eq(accounts.providerId, "credential"),
        ),
      );
  }
  return firstSignIn ? goalFor(path) : null;
}
