import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import type { AnyDatabase } from "@/db/database";
import { mcpKeys, people } from "@/db/schema";

export const KEY_PREFIX = "sit_";

export const hashKey = (key: string) =>
  createHash("sha256").update(key).digest("hex");

export type McpKey = {
  id: string;
  createdAt: Date;
  lastUsedAt: Date | null;
};

export async function createKey(
  db: AnyDatabase,
  personId: string,
  now: Date,
): Promise<{ id: string; key: string }> {
  const key = `${KEY_PREFIX}${randomBytes(24).toString("base64url")}`;
  const [row] = await db
    .insert(mcpKeys)
    .values({
      id: randomUUID(),
      personId,
      keyHash: hashKey(key),
      createdAt: now,
    })
    .returning({ id: mcpKeys.id });
  return { id: row.id, key };
}

export async function listKeys(
  db: AnyDatabase,
  personId: string,
): Promise<McpKey[]> {
  return db
    .select({
      id: mcpKeys.id,
      createdAt: mcpKeys.createdAt,
      lastUsedAt: mcpKeys.lastUsedAt,
    })
    .from(mcpKeys)
    .where(eq(mcpKeys.personId, personId))
    .orderBy(desc(mcpKeys.createdAt));
}

export async function revokeKey(
  db: AnyDatabase,
  personId: string,
  id: string,
): Promise<void> {
  await db
    .delete(mcpKeys)
    .where(and(eq(mcpKeys.id, id), eq(mcpKeys.personId, personId)));
}

export type KeyHolder = {
  keyId: string;
  person: {
    id: string;
    email: string;
    access: "none" | "free_week" | "lifetime" | "subscription";
    freeWeekEndsAt: Date | null;
    subscriptionEndsAt: Date | null;
  };
};

export async function keyHolder(
  db: AnyDatabase,
  key: string,
  now: Date,
): Promise<KeyHolder | null> {
  const [row] = await db
    .select({
      keyId: mcpKeys.id,
      id: people.id,
      email: people.email,
      access: people.access,
      freeWeekEndsAt: people.freeWeekEndsAt,
      subscriptionEndsAt: people.subscriptionEndsAt,
    })
    .from(mcpKeys)
    .innerJoin(people, eq(people.id, mcpKeys.personId))
    .where(eq(mcpKeys.keyHash, hashKey(key)));
  if (!row) return null;
  await db
    .update(mcpKeys)
    .set({ lastUsedAt: now })
    .where(eq(mcpKeys.id, row.keyId));
  return {
    keyId: row.keyId,
    person: {
      id: row.id,
      email: row.email,
      access: row.access,
      freeWeekEndsAt: row.freeWeekEndsAt,
      subscriptionEndsAt: row.subscriptionEndsAt,
    },
  };
}

export function bearerKey(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}
