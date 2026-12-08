import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { accounts, people } from "@/db/schema";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

async function findOrCreate(db: AnyDatabase, address: string, now: Date) {
  await db
    .insert(people)
    .values({
      id: randomUUID(),
      email: address,
      unsubscribeToken: randomBytes(24).toString("base64url"),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: people.email });
  const [person] = await db
    .select()
    .from(people)
    .where(eq(people.email, address));
  if (!person.confirmedAt) {
    await db
      .delete(accounts)
      .where(
        and(
          eq(accounts.userId, person.id),
          eq(accounts.providerId, "credential"),
        ),
      );
  }
  return person;
}

const CHECKOUT_PLACEHOLDER = "checkout:";

export const checkoutPlaceholder = (checkoutId: string) =>
  `${CHECKOUT_PLACEHOLDER}${checkoutId}`;

const keptOrderId = (kept: string | null, orderId: string | null) =>
  kept && !(orderId && kept.startsWith(CHECKOUT_PLACEHOLDER)) ? kept : orderId;

export async function buy(
  db: AnyDatabase,
  { email, orderId, now }: { email: string; orderId: string | null; now: Date },
) {
  const address = normalizeEmail(email);
  const person = await findOrCreate(db, address, now);
  const [bought] = await db
    .update(people)
    .set({
      access: "lifetime",
      polarOrderId: keptOrderId(person.polarOrderId, orderId),
      updatedAt: now,
    })
    .where(eq(people.id, person.id))
    .returning();
  return bought;
}

export async function setSubscription(
  db: AnyDatabase,
  {
    email,
    endsAt,
    periodStart,
    now,
  }: { email: string; endsAt: Date; periodStart?: Date | null; now: Date },
) {
  const address = normalizeEmail(email);
  const person = await findOrCreate(db, address, now);
  if (person.access === "lifetime") return person;
  if (
    periodStart &&
    person.refundedPeriodStart &&
    periodStart <= person.refundedPeriodStart
  )
    return person;
  const [subscribed] = await db
    .update(people)
    .set({
      access: "subscription",
      subscriptionEndsAt: endsAt,
      updatedAt: now,
    })
    .where(eq(people.id, person.id))
    .returning();
  return subscribed;
}

export async function endRefundedPeriod(
  db: AnyDatabase,
  { email, periodStart, now }: { email: string; periodStart: Date; now: Date },
) {
  await db
    .update(people)
    .set({
      subscriptionEndsAt: now,
      refundedPeriodStart: periodStart,
      updatedAt: now,
    })
    .where(
      and(
        eq(people.email, normalizeEmail(email)),
        eq(people.access, "subscription"),
      ),
    );
}

export async function endLifetime(
  db: AnyDatabase,
  {
    orderId,
    checkoutId,
    now,
  }: { orderId: string; checkoutId?: string | null; now: Date },
) {
  const ids = checkoutId
    ? [orderId, checkoutPlaceholder(checkoutId)]
    : [orderId];
  await db
    .update(people)
    .set({
      access: "free_week",
      freeWeekEndsAt: now,
      polarOrderId: null,
      updatedAt: now,
    })
    .where(
      and(inArray(people.polarOrderId, ids), eq(people.access, "lifetime")),
    );
}

export async function lifetimeOrder(db: AnyDatabase, orderId: string) {
  const [buyer] = await db
    .select({ id: people.id })
    .from(people)
    .where(
      and(eq(people.polarOrderId, orderId), eq(people.access, "lifetime")),
    );
  return Boolean(buyer);
}
