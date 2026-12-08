import { eq } from "drizzle-orm";
import {
  type Auth,
  confirmMailFailed,
  passwordSetterCookie,
} from "@/auth/auth";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";
import { flashEmailCookie } from "./flash";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;

export const SIGN_IN_ERRORS = {
  credentials: "Try another email address or password.",
  email: "Enter your email.",
  short: `A password is ${MIN_PASSWORD} characters or more.`,
  later: "Try again later.",
  soon: "Try again in a few minutes.",
} as const;

export type SignInError = keyof typeof SIGN_IN_ERRORS;

export type Outcome = { to: string; cookies: string[] };

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalEmail = (email: string) => email.trim().toLowerCase();

const back = (error: SignInError, email?: string): Outcome => ({
  to: `/session/new?error=${error}`,
  cookies: email ? [flashEmailCookie(email)] : [],
});

const cookiesOf = (response: Response) => response.headers.getSetCookie();

export async function sendMagicLink(
  auth: Auth,
  rawEmail: string,
  headers: Headers,
): Promise<Outcome> {
  const email = normalEmail(rawEmail);
  if (EMAIL.test(email)) {
    try {
      await auth.api.signInMagicLink({
        body: { email, callbackURL: "/desk" },
        headers,
      });
    } catch {
      return back("later", email);
    }
  }
  return { to: "/session/new?sent=1", cookies: [] };
}

export async function passwordSignIn(
  auth: Auth,
  db: AnyDatabase,
  rawEmail: string,
  password: string,
  headers: Headers,
): Promise<Outcome> {
  const email = normalEmail(rawEmail);
  const [known] = await db
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email));
  if (!known) {
    if (!EMAIL.test(email)) return back("email", email);
    if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD)
      return back("short", email);
    let personId: string;
    try {
      const signedUp = await auth.api.signUpEmail({
        body: { email, password, name: "" },
        headers,
      });
      personId = signedUp.user.id;
    } catch {
      return back("later", email);
    }
    if (confirmMailFailed(auth, email)) return back("later", email);
    return {
      to: "/session/new?sent=confirm",
      cookies: [passwordSetterCookie(auth, personId)],
    };
  }
  let response: Response;
  try {
    response = await auth.api.signInEmail({
      body: { email, password, callbackURL: "/desk" },
      headers,
      asResponse: true,
    });
  } catch {
    return back("later", email);
  }
  if (response.ok) return { to: "/desk", cookies: cookiesOf(response) };
  if (response.status >= 500) return back("later", email);
  if (response.status === 403) {
    if (confirmMailFailed(auth, email)) return back("later", email);
    return {
      to: "/session/new?sent=confirm",
      cookies: [passwordSetterCookie(auth, known.id)],
    };
  }
  return back("credentials", email);
}

export async function sendsSignUpMail(db: AnyDatabase, rawEmail: string) {
  const [person] = await db
    .select({ confirmedAt: people.confirmedAt, access: people.access })
    .from(people)
    .where(eq(people.email, normalEmail(rawEmail)));
  return !person || (person.confirmedAt === null && person.access === "none");
}

export async function signOut(auth: Auth, headers: Headers): Promise<Outcome> {
  const response = await auth.api.signOut({ headers, asResponse: true });
  return { to: "/", cookies: cookiesOf(response) };
}
