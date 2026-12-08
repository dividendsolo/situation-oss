import { cookies, headers } from "next/headers";
import {
  type Access,
  type AccessState,
  accessFor,
  VIEW_AS_COOKIE,
  viewAsState,
} from "@/access/access";
import { hasPassword } from "@/auth/password-account";
import { getAuth } from "@/auth/server";
import { renewedSessionCookies, sessionCookies } from "@/auth/session-cookie";
import { loadTesters } from "@/config/situations";
import { getDb } from "@/db/server";
import type { GuestRequest } from "@/guest-cache/guest";

export type Visitor = {
  person: {
    id: string;
    email: string;
    access: "none" | "free_week" | "lifetime" | "subscription";
    freeWeekEndsAt: Date | null;
    subscriptionEndsAt: Date | null;
    confirmedAt: Date | null;
    dailySubscribed: boolean;
    unsubscribeToken: string;
    hasPassword: boolean;
  } | null;
  access: Access;
  tester: boolean;
  viewAs: AccessState | null;
};

export const isTester = (email: string, testers = loadTesters()) =>
  testers.includes(email.toLowerCase());

export const readerState = (visitor: Visitor) =>
  `${visitor.person ? "in" : "out"}:${visitor.access.state}`;

export type GuestQuery = Record<string, string | string[] | undefined>;

export async function guestRequest(
  visitor: Visitor,
  method: string,
  query: GuestQuery,
  readKeys: readonly string[],
): Promise<GuestRequest> {
  return {
    method,
    live: visitor.access.live,
    signedIn: visitor.person !== null,
    query,
    readKeys,
    cookies: await cookies(),
  };
}

export async function currentVisitor(now: Date): Promise<Visitor> {
  return (await readVisitor(now)).visitor;
}

export type VisitorRead = { visitor: Visitor; renewed: string[] };

export async function readVisitor(now: Date): Promise<VisitorRead> {
  const request = await headers();
  const answer = await getAuth().api.getSession({
    headers: request,
    returnHeaders: true,
  });
  const fromAuth = sessionCookies(answer.headers?.getSetCookie() ?? []);
  const read = answer.response;
  if (!read) {
    return {
      visitor: {
        person: null,
        access: accessFor(null, now),
        tester: false,
        viewAs: null,
      },
      renewed: fromAuth,
    };
  }
  const { user } = read;
  const person = {
    id: user.id,
    email: user.email,
    access: (user.access ?? "none") as
      | "none"
      | "free_week"
      | "lifetime"
      | "subscription",
    freeWeekEndsAt: user.freeWeekEndsAt ? new Date(user.freeWeekEndsAt) : null,
    subscriptionEndsAt: user.subscriptionEndsAt
      ? new Date(user.subscriptionEndsAt)
      : null,
    confirmedAt: user.confirmedAt ? new Date(user.confirmedAt) : null,
    dailySubscribed: Boolean(user.dailySubscribed),
    unsubscribeToken: user.unsubscribeToken ?? "",
    hasPassword: await hasPassword(getDb(), user.id),
  };
  const tester = isTester(person.email);
  const viewAs = tester
    ? (viewAsState((await cookies()).get(VIEW_AS_COOKIE)?.value) ?? null)
    : null;
  return {
    visitor: {
      person,
      access: accessFor(person, now, viewAs ?? undefined),
      tester,
      viewAs,
    },
    renewed:
      fromAuth.length > 0
        ? fromAuth
        : renewedSessionCookies(
            request.get("cookie"),
            new Date(read.session.expiresAt),
            now,
          ),
  };
}
