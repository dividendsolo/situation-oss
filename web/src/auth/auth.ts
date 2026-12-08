import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { and, eq, like } from "drizzle-orm";
import { ACQUISITION_COOKIE, readFirstTouch } from "@/analytics/acquisition";
import { GOAL_COOKIE, GOAL_COOKIE_OPTIONS } from "@/analytics/goals";
import type { AnyDatabase } from "@/db/database";
import * as schema from "@/db/schema";
import { renderConfirm } from "@/mail/confirm";
import type { SendMail } from "@/mail/mailer";
import {
  RESET_EXPIRES_IN_SECONDS,
  renderReset,
  resetPasswordUrl,
} from "@/mail/reset";
import { renderSignIn } from "@/mail/sign-in";
import {
  appendQuietly,
  type RollbackLog,
  silentRollbackLog,
} from "@/rollback/log";
import {
  LAST_SIGN_IN_COOKIE,
  LAST_SIGN_IN_OPTIONS,
  type SignInMethod,
} from "@/session/last-sign-in";
import { buyerSession } from "./buyer-session";
import { CONFIRM_EMAIL_PATH, recordSignIn } from "./first-sign-in";
import { mailRateLimit } from "./mail-rate-limit";
import { passwords } from "./passwords";
import { serverOnlyReset } from "./server-only-reset";

export type AuthDeps = {
  db: AnyDatabase;
  sendMail: SendMail;
  baseURL: string;
  secret: string;
  now?: () => Date;
  rollbackLog?: RollbackLog;
};

const PASSWORD_PROOF_PATH = "/sign-in/email";

const LINK_PATHS = new Set(["/magic-link/verify", CONFIRM_EMAIL_PATH]);

const NO_NAME_OR_PICTURE = { name: "", image: null };

const PASSWORD_SETTER_COOKIE = "password_setter";

const PASSWORD_SETTER_SECONDS = 24 * 60 * 60;

const setterProof = (secret: string, personId: string) =>
  createHmac("sha256", secret)
    .update(`password-setter:${personId}`)
    .digest("base64url");

const sameProof = (given: string | null | undefined, expected: string) =>
  Boolean(given) &&
  Buffer.byteLength(given ?? "") === Buffer.byteLength(expected) &&
  timingSafeEqual(Buffer.from(given ?? ""), Buffer.from(expected));

const signInMethodFor = (
  path: string | undefined,
  provedPassword: boolean,
): SignInMethod | null => {
  if (provedPassword) return "password";
  return path && LINK_PATHS.has(path) ? "link" : null;
};

export function createAuth({
  db,
  sendMail,
  baseURL,
  secret,
  now = () => new Date(),
  rollbackLog = silentRollbackLog,
}: AuthDeps) {
  const undelivered = new Set<string>();
  const auth = betterAuth({
    baseURL,
    secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        people: schema.people,
        sessions: schema.sessions,
        accounts: schema.accounts,
        verifications: schema.verifications,
      },
    }),
    user: {
      modelName: "people",
      additionalFields: {
        access: { type: "string", defaultValue: "none", input: false },
        freeWeekEndsAt: { type: "date", required: false, input: false },
        subscriptionEndsAt: { type: "date", required: false, input: false },
        confirmedAt: { type: "date", required: false, input: false },
        dailySubscribed: { type: "boolean", defaultValue: false, input: false },
        unsubscribedAt: { type: "date", required: false, input: false },
        unsubscribeToken: { type: "string", required: false, input: false },
        polarOrderId: { type: "string", required: false, input: false },
        signedInAt: { type: "date", required: false, input: false },
        landingPath: { type: "string", required: false, input: false },
        referrer: { type: "string", required: false, input: false },
        utmSource: { type: "string", required: false, input: false },
        utmMedium: { type: "string", required: false, input: false },
        utmCampaign: { type: "string", required: false, input: false },
        utmTerm: { type: "string", required: false, input: false },
        utmContent: { type: "string", required: false, input: false },
        firstSeenAt: { type: "date", required: false, input: false },
      },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
    },
    session: { modelName: "sessions" },
    account: { modelName: "accounts" },
    verification: { modelName: "verifications" },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      password: passwords,
      resetPasswordTokenExpiresIn: RESET_EXPIRES_IN_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        const mail = renderReset({
          url: resetPasswordUrl(baseURL, token),
          baseURL,
        });
        await sendMail({ to: user.email, ...mail });
      },
      onPasswordReset: async ({ user }) => {
        await db
          .delete(schema.verifications)
          .where(
            and(
              like(schema.verifications.identifier, "reset-password:%"),
              eq(schema.verifications.value, user.id),
            ),
          );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * 60 * 60,
      sendVerificationEmail: async ({ user, url }) => {
        try {
          const [person] = await db
            .select({ unsubscribeToken: schema.people.unsubscribeToken })
            .from(schema.people)
            .where(eq(schema.people.email, user.email))
            .limit(1);
          const mail = renderConfirm({
            url,
            baseURL,
            unsubscribeToken: person?.unsubscribeToken,
          });
          await sendMail({ to: user.email, ...mail });
        } catch (error) {
          undelivered.add(user.email.toLowerCase());
          throw error;
        }
      },
    },
    plugins: [
      serverOnlyReset(),
      mailRateLimit(),
      buyerSession(),
      magicLink({
        expiresIn: 15 * 60,
        sendMagicLink: async ({ email, url }) => {
          await sendMail({ to: email, ...renderSignIn({ url, baseURL }) });
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              ...NO_NAME_OR_PICTURE,
              unsubscribeToken: randomBytes(24).toString("base64url"),
            },
          }),
          after: async (user) => {
            await appendQuietly(rollbackLog, {
              kind: "sign_up",
              at: now().toISOString(),
              email: user.email,
            });
          },
        },
        update: {
          before: async (user) => ({
            data: { ...user, ...NO_NAME_OR_PICTURE },
          }),
        },
      },
      session: {
        create: {
          after: async (session, ctx) => {
            const provedPassword =
              ctx?.path === PASSWORD_PROOF_PATH ||
              (ctx?.path === CONFIRM_EMAIL_PATH &&
                sameProof(
                  ctx.getCookie(PASSWORD_SETTER_COOKIE),
                  setterProof(secret, session.userId),
                ));
            const goal = await recordSignIn(db, session.userId, now(), {
              provedPassword,
              path: ctx?.path,
              firstTouch: readFirstTouch(ctx?.getCookie(ACQUISITION_COOKIE)),
            });
            if (goal) ctx?.setCookie(GOAL_COOKIE, goal, GOAL_COOKIE_OPTIONS);
            const method = signInMethodFor(ctx?.path, provedPassword);
            if (method)
              ctx?.setCookie(LAST_SIGN_IN_COOKIE, method, LAST_SIGN_IN_OPTIONS);
          },
        },
      },
    },
  });
  confirmMailFailures.set(auth, undelivered);
  setterSecrets.set(auth, secret);
  return auth;
}

export type Auth = ReturnType<typeof createAuth>;

const confirmMailFailures = new WeakMap<object, Set<string>>();

const setterSecrets = new WeakMap<object, string>();

export function passwordSetterCookie(auth: Auth, personId: string) {
  const secret = setterSecrets.get(auth) ?? "";
  return `${PASSWORD_SETTER_COOKIE}=${setterProof(secret, personId)}; Path=/; Max-Age=${PASSWORD_SETTER_SECONDS}; HttpOnly; SameSite=Lax; Secure`;
}

export function confirmMailFailed(auth: Auth, email: string) {
  const failures = confirmMailFailures.get(auth);
  const key = email.toLowerCase();
  if (!failures?.has(key)) return false;
  failures.delete(key);
  return true;
}
