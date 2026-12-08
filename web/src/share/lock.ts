import { createHmac, timingSafeEqual } from "node:crypto";
import { GUEST_DELAY_MS, readerNow } from "@/access/access";
import { currentVisitor } from "@/desk/visitor";

const TOKEN_CHARS = 22;

const secretFrom = (env: NodeJS.ProcessEnv = process.env) =>
  env.BETTER_AUTH_SECRET ?? "";

export const shareToken = (id: string, secret = secretFrom()) =>
  createHmac("sha256", secret)
    .update(`share:${id}`)
    .digest("base64url")
    .slice(0, TOKEN_CHARS);

export function tokenOpens(
  id: string,
  token: string | null,
  secret = secretFrom(),
) {
  if (!token) return false;
  const expected = Buffer.from(shareToken(id, secret));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type ShareLock = {
  readerNow: Date;
  guestNow: Date;
  token: string | null;
};

export const guestNowOf = (now: Date) =>
  new Date(now.getTime() - GUEST_DELAY_MS);

export const guestShows = (at: Date, guestNow: Date) =>
  at.getTime() <= guestNow.getTime();

export const guestHides = (at: Date, now: Date) =>
  !guestShows(at, guestNowOf(now));

export const rowToken = (
  line: { id: string; at: Date },
  { live, now }: { live: boolean; now: Date },
) => (live && guestHides(line.at, now) ? shareToken(line.id) : null);

export const lineIsOpen = (
  line: { id: string; at: Date },
  { readerNow: reader, token }: Pick<ShareLock, "readerNow" | "token">,
) => line.at.getTime() <= reader.getTime() || tokenOpens(line.id, token);

export const tokenForLine = (line: { id: string }, token: string | null) =>
  tokenOpens(line.id, token) ? token : null;

export async function lockFor(
  token: string | null,
  now: Date = new Date(),
): Promise<ShareLock> {
  const visitor = await currentVisitor(now);
  return {
    readerNow: readerNow(visitor.access, now),
    guestNow: guestNowOf(now),
    token,
  };
}
