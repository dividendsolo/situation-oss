import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/auth/auth";
import { people, sessions, verifications } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { testDatabase } from "@/test/database";
import { flashEmailCookie } from "./flash";
import { allow, LIMITS } from "./guard";
import {
  PASSWORD_ERRORS,
  requestReset,
  resetLater,
  resetPassword,
  resetTokenValid,
} from "./passwords";
import { passwordSignIn, sendMagicLink } from "./sign-in";

const sent: Mail[] = [];
let db: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof createAuth>;

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL: "http://localhost:3475",
    secret: "test-secret-that-is-long-enough-for-better-auth",
  });
  await auth.api.signUpEmail({
    body: {
      email: "reset@example.com",
      password: "secret-password-1",
      name: "",
    },
  });
  await db
    .update(people)
    .set({ confirmedAt: new Date(), emailVerified: true })
    .where(eq(people.email, "reset@example.com"));
  await sendMagicLink(auth, "nopassword@example.com", new Headers());
});

beforeEach(() => {
  sent.length = 0;
});

const headers = () => new Headers();

const tokenIn = (mail: Mail | undefined) => {
  const token = mail?.text.match(/\/passwords\/([^/]+)\/edit/)?.[1];
  if (!token) throw new Error("no reset link in the mail");
  return decodeURIComponent(token);
};

const requestToken = async () => {
  await requestReset(auth, db, "reset@example.com", headers());
  return tokenIn(sent.at(-1));
};

describe("forgot password", () => {
  it("emails a reset link to a person with a password and goes back to sign in", async () => {
    const outcome = await requestReset(
      auth,
      db,
      " Reset@Example.com ",
      headers(),
    );
    expect(outcome.to).toBe("/session/new");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("reset@example.com");
    expect(sent[0]?.subject).toBe("Reset your password");
    expect(sent[0]?.text).toMatch(
      /Reset my password:\nhttp:\/\/localhost:3475\/passwords\/[^/\s]+\/edit\?utm_campaign=password&utm_medium=password&utm_source=email\n/,
    );
  });

  it("says the same and sends nothing for an unknown email or a person without a password", async () => {
    expect(
      (await requestReset(auth, db, "who@example.com", headers())).to,
    ).toBe("/session/new");
    expect(
      (await requestReset(auth, db, "nopassword@example.com", headers())).to,
    ).toBe("/session/new");
    expect(sent).toEqual([]);
  });

  it("a failed mail still goes back to sign in, as Rails deliver_later did", async () => {
    const broken = createAuth({
      db,
      sendMail: async () => {
        throw new Error("EAUTH");
      },
      baseURL: "http://localhost:3475",
      secret: "test-secret-that-is-long-enough-for-better-auth",
    });
    expect(
      (await requestReset(broken, db, "reset@example.com", headers())).to,
    ).toBe("/session/new");
  });

  it("the reset link expires in 15 minutes", async () => {
    const token = await requestToken();
    const [row] = await db
      .select()
      .from(verifications)
      .where(eq(verifications.identifier, `reset-password:${token}`));
    const minutes = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15);
    expect(await resetTokenValid(auth, token)).toBe(true);
    expect(await resetTokenValid(auth, "not-a-token")).toBe(false);
  });

  it("an unknown token goes to the request page with the invalid alert", async () => {
    const outcome = await resetPassword(
      auth,
      "not-a-token",
      "new-password-1",
      "new-password-1",
      headers(),
    );
    expect(outcome.to).toBe("/passwords/new?error=invalid");
    expect(PASSWORD_ERRORS.invalid).toBe(
      "Password reset link is invalid or has expired.",
    );
  });

  it("passwords that do not match, are blank, or are too long go back to the reset page", async () => {
    const token = await requestToken();
    const back = `/passwords/${encodeURIComponent(token)}/edit?error=mismatch`;
    expect(
      (
        await resetPassword(
          auth,
          token,
          "new-password-1",
          "other-password",
          headers(),
        )
      ).to,
    ).toBe(back);
    expect((await resetPassword(auth, token, "", "", headers())).to).toBe(back);
    const long = "x".repeat(73);
    expect((await resetPassword(auth, token, long, long, headers())).to).toBe(
      back,
    );
    expect(
      (await resetPassword(auth, token, "short", "short", headers())).to,
    ).toBe(`/passwords/${encodeURIComponent(token)}/edit?error=short`);
    expect(await resetTokenValid(auth, token)).toBe(true);
  });

  it("a good reset sets the new password, signs out every session, and the link works once", async () => {
    const signedIn = await passwordSignIn(
      auth,
      db,
      "reset@example.com",
      "secret-password-1",
      headers(),
    );
    expect(signedIn.to).toBe("/desk");
    const [person] = await db
      .select()
      .from(people)
      .where(eq(people.email, "reset@example.com"));
    const personId = person?.id ?? "";
    expect(
      await db.select().from(sessions).where(eq(sessions.userId, personId)),
    ).not.toHaveLength(0);

    const token = await requestToken();
    const outcome = await resetPassword(
      auth,
      token,
      "brand-new-password",
      "brand-new-password",
      headers(),
    );
    expect(outcome.to).toBe("/session/new");
    expect(
      await db.select().from(sessions).where(eq(sessions.userId, personId)),
    ).toHaveLength(0);
    expect(
      (
        await passwordSignIn(
          auth,
          db,
          "reset@example.com",
          "secret-password-1",
          headers(),
        )
      ).to,
    ).toContain("error=credentials");
    expect(
      (
        await passwordSignIn(
          auth,
          db,
          "reset@example.com",
          "brand-new-password",
          headers(),
        )
      ).to,
    ).toBe("/desk");
    expect(
      (
        await resetPassword(
          auth,
          token,
          "another-password",
          "another-password",
          headers(),
        )
      ).to,
    ).toBe("/passwords/new?error=invalid");
  });

  it("the request is limited to 10 in 3 minutes per client, as in Rails", () => {
    const at = 1_000_000;
    for (let i = 0; i < 10; i++)
      expect(allow(LIMITS.passwordReset, "203.0.113.9", at)).toBe(true);
    expect(allow(LIMITS.passwordReset, "203.0.113.9", at)).toBe(false);
    expect(allow(LIMITS.passwordReset, "203.0.113.9", at + 3 * 60 * 1000)).toBe(
      true,
    );
  });

  it("a limited request goes back with the email in the flash cookie, never in the URL", () => {
    const outcome = resetLater(" Reset@Example.com ");
    expect(outcome).toEqual({
      to: "/passwords/new?error=later",
      cookies: [flashEmailCookie("reset@example.com")],
    });
    expect(resetLater("").cookies).toEqual([]);
  });

  it("no reset outcome carries the email in its URL", async () => {
    const outcomes = [
      await requestReset(auth, db, "reset@example.com", new Headers()),
      await requestReset(auth, db, "nobody@example.com", new Headers()),
      await resetPassword(auth, "nope", "a", "a", new Headers()),
      resetLater("reset@example.com"),
    ];
    for (const { to } of outcomes) {
      expect(to).not.toMatch(/email|%40|@/);
    }
  });

  it("a good reset ends every other open reset link, as the Rails token did", async () => {
    const first = await requestToken();
    const second = await requestToken();
    expect(await resetTokenValid(auth, second)).toBe(true);
    expect(
      (
        await resetPassword(
          auth,
          first,
          "after-reset-password",
          "after-reset-password",
          headers(),
        )
      ).to,
    ).toBe("/session/new");
    expect(await resetTokenValid(auth, second)).toBe(false);
    expect(
      (
        await resetPassword(
          auth,
          second,
          "another-password",
          "another-password",
          headers(),
        )
      ).to,
    ).toBe("/passwords/new?error=invalid");
  });
});

describe("Better Auth's own reset endpoints over HTTP", () => {
  const origin = "http://localhost:3475";
  const post = (path: string, body: unknown) =>
    auth.handler(
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify(body),
      }),
    );
  const resetRows = async () =>
    (await db.select().from(verifications)).filter((row) =>
      row.identifier.startsWith("reset-password:"),
    ).length;

  it("answer 404 and make no token, so only the /passwords routes start or finish a reset", async () => {
    const before = await resetRows();
    for (const path of [
      "/api/auth/request-password-reset",
      "/api/auth/request-password-reset/",
      "/api/auth/REQUEST-PASSWORD-RESET",
      "/api/auth/request%2Dpassword-reset",
      "/api/auth//request-password-reset",
    ]) {
      const response = await post(path, {
        email: "nopassword@example.com",
        redirectTo: "/",
      });
      expect(response.status, path).toBe(404);
    }
    expect(
      (
        await post("/api/auth/request-password-reset", {
          email: "reset@example.com",
        })
      ).status,
    ).toBe(404);
    expect(await resetRows()).toBe(before);
    expect(sent).toEqual([]);

    const token = await requestToken();
    expect(
      (
        await post("/api/auth/reset-password", {
          token,
          newPassword: "taken-over-password",
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await auth.handler(
          new Request(
            `${origin}/api/auth/reset-password/${token}?callbackURL=/`,
          ),
        )
      ).status,
    ).toBe(404);
    expect(await resetTokenValid(auth, token)).toBe(true);
  });

  it("leave the other auth endpoints alone", async () => {
    const response = await auth.handler(
      new Request(`${origin}/api/auth/get-session`, { headers: { origin } }),
    );
    expect(response.status).toBe(200);
  });
});
