export const LAST_SIGN_IN_COOKIE = "last_sign_in";

export const LAST_SIGN_IN_SECONDS = 400 * 24 * 60 * 60;

export const LAST_SIGN_IN_OPTIONS = {
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: true,
  maxAge: LAST_SIGN_IN_SECONDS,
} as const;

export type SignInMethod = "link" | "password";

export function lastSignInMethod(
  value: string | undefined,
): SignInMethod | null {
  return value === "link" || value === "password" ? value : null;
}
