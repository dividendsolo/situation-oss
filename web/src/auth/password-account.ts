import { and, eq, isNotNull, type SQL } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { accounts, people } from "@/db/schema";

const withPassword = (person: SQL) =>
  and(
    person,
    eq(accounts.providerId, "credential"),
    isNotNull(accounts.password),
  );

export async function hasPassword(db: AnyDatabase, personId: string) {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(withPassword(eq(accounts.userId, personId)));
  return Boolean(row);
}

export async function hasPasswordForEmail(db: AnyDatabase, email: string) {
  const [row] = await db
    .select({ id: people.id })
    .from(people)
    .innerJoin(accounts, eq(accounts.userId, people.id))
    .where(withPassword(eq(people.email, email)));
  return Boolean(row);
}
