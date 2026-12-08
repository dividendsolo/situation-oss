import { cookieOf } from "@/http/cookies";

const PREFIX = "better-auth";

export const SESSION_COOKIE_NAMES = [
  `${PREFIX}.session_token`,
  `${PREFIX}-session_token`,
  `__Secure-${PREFIX}.session_token`,
  `__Secure-${PREFIX}-session_token`,
];

export const carriesSession = (has: (name: string) => boolean) =>
  SESSION_COOKIE_NAMES.some((name) => has(name));

export const sessionCookies = (setCookies: readonly string[]) =>
  setCookies.filter((cookie) =>
    SESSION_COOKIE_NAMES.some((name) => cookie.startsWith(`${name}=`)),
  );

export function withSessionCookies(
  response: Response,
  cookies: readonly string[],
) {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

export const heldSessionCookies = (cookieHeader: string | null) =>
  SESSION_COOKIE_NAMES.flatMap((name) => {
    const value = cookieOf(cookieHeader, name);
    return value === null ? [] : [{ name, value }];
  });

export const sessionCookie = (
  name: string,
  value: string,
  maxAgeSeconds: number,
) =>
  [
    `${name}=${value}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
    "SameSite=Lax",
    ...(name.startsWith("__Secure-") ? ["Secure"] : []),
  ].join("; ");

export const renewedSessionCookies = (
  cookieHeader: string | null,
  expiresAt: Date,
  now: Date,
) =>
  heldSessionCookies(cookieHeader).map(({ name, value }) =>
    sessionCookie(
      name,
      value,
      Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)),
    ),
  );
