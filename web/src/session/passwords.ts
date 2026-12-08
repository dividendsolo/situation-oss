import type { Auth } from "@/auth/auth";
import { hasPasswordForEmail } from "@/auth/password-account";
import type { AnyDatabase } from "@/db/database";
import { flashEmailCookie } from "./flash";
import {
  MAX_PASSWORD,
  MIN_PASSWORD,
  normalEmail,
  type Outcome,
} from "./sign-in";

export const PASSWORD_ERRORS = {
  later: "Try again later.",
  invalid: "Password reset link is invalid or has expired.",
  mismatch: "Passwords did not match.",
  short: `A password is ${MIN_PASSWORD} characters or more.`,
} as const;

export type PasswordError = keyof typeof PASSWORD_ERRORS;

const go = (to: string): Outcome => ({ to, cookies: [] });

export function resetLater(rawEmail: string): Outcome {
  const email = normalEmail(rawEmail);
  return {
    to: "/passwords/new?error=later",
    cookies: email ? [flashEmailCookie(email)] : [],
  };
}

const editPath = (token: string, error: PasswordError) =>
  `/passwords/${encodeURIComponent(token)}/edit?error=${error}`;

export async function requestReset(
  auth: Auth,
  db: AnyDatabase,
  rawEmail: string,
  headers: Headers,
): Promise<Outcome> {
  const email = normalEmail(rawEmail);
  if (await hasPasswordForEmail(db, email)) {
    await auth.api
      .requestPasswordReset({ body: { email }, headers })
      .catch((error: unknown) => console.error("password reset mail", error));
  }
  return go("/session/new");
}

export async function resetTokenValid(auth: Auth, token: string) {
  if (!token) return false;
  const context = await auth.$context;
  const verification = await context.internalAdapter.findVerificationValue(
    `reset-password:${token}`,
  );
  return Boolean(verification && verification.expiresAt > new Date());
}

export async function resetPassword(
  auth: Auth,
  token: string,
  password: string,
  confirmation: string,
  headers: Headers,
): Promise<Outcome> {
  if (!(await resetTokenValid(auth, token)))
    return go("/passwords/new?error=invalid");
  if (!password || password !== confirmation || password.length > MAX_PASSWORD)
    return go(editPath(token, "mismatch"));
  if (password.length < MIN_PASSWORD) return go(editPath(token, "short"));
  try {
    await auth.api.resetPassword({
      body: { token, newPassword: password },
      headers,
    });
  } catch {
    return go("/passwords/new?error=invalid");
  }
  return go("/session/new");
}
