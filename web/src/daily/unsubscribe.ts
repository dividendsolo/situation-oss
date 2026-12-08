import { eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";

export async function unsubscribe(db: AnyDatabase, token: string, now: Date) {
  const updated = await db
    .update(people)
    .set({ dailySubscribed: false, unsubscribedAt: now, updatedAt: now })
    .where(eq(people.unsubscribeToken, token))
    .returning({ id: people.id });
  return updated.length > 0;
}

export async function resubscribe(
  db: AnyDatabase,
  personId: string,
  now: Date,
) {
  const [person] = await db
    .select({ confirmedAt: people.confirmedAt })
    .from(people)
    .where(eq(people.id, personId));
  if (!person) return false;
  await db
    .update(people)
    .set({
      dailySubscribed: true,
      unsubscribedAt: null,
      confirmedAt: person.confirmedAt ?? now,
      updatedAt: now,
    })
    .where(eq(people.id, personId));
  return true;
}
