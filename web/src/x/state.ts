import { eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { xWireState } from "@/db/schema";

export const DOWN_FOR_MS = 5 * 60 * 1000;

export async function wireState(db: AnyDatabase) {
  const [row] = await db.select().from(xWireState).where(eq(xWireState.id, 1));
  return row;
}

export async function writeState(
  db: AnyDatabase,
  values: Partial<typeof xWireState.$inferInsert>,
) {
  await db
    .insert(xWireState)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: xWireState.id, set: values });
}

export async function heldUntil(db: AnyDatabase, now: Date) {
  const until = (await wireState(db))?.holdUntil;
  return until && until > now ? until : null;
}

export async function hold(db: AnyDatabase, until: Date) {
  await writeState(db, { holdUntil: until });
}

export type Down = { reason: string; until: Date | null; since: Date };

export async function downState(
  db: AnyDatabase,
  now: Date,
): Promise<Down | null> {
  const row = await wireState(db);
  if (!row?.downReason || !row.downMarkedAt || !row.downSince) return null;
  if (now.getTime() - row.downMarkedAt.getTime() > DOWN_FOR_MS) return null;
  return { reason: row.downReason, until: row.downUntil, since: row.downSince };
}

export async function markDown(
  db: AnyDatabase,
  now: Date,
  reason: string,
  until: Date | null = null,
) {
  const current = await downState(db, now);
  await writeState(db, {
    downReason: reason,
    downUntil: until,
    downSince: current?.since ?? now,
    downMarkedAt: now,
  });
}

export async function markUp(db: AnyDatabase, now: Date) {
  if (await downState(db, now)) {
    await writeState(db, {
      downReason: null,
      downUntil: null,
      downSince: null,
      downMarkedAt: null,
    });
  }
}
