import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/auth/auth";
import { resubscribe } from "@/daily/unsubscribe";
import { people } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { testDatabase } from "@/test/database";
import {
  clearFlashEmailCookie,
  flashEmailCookie,
  readFlashEmail,
} from "./flash";
import { passwordSignIn, sendMagicLink, signOut } from "./sign-in";

const sent: Mail[] = [];
const now = new Date("2026-10-11T12:00:00Z");
let db: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof createAuth>;

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL: "http://localhost:3000",
    secret: "test-secret-that-is-long-enough-for-better-auth",
    now: () => now,
  });
});

beforeEach(() => {
  sent.length = 0;
});

const headers = () => new Headers();
const find = async (email: string) =>
  (await db.select().from(people).where(eq(people.email, email)))[0];

describe("the sign-in page", () => {
  it("the magic link form sends a link and says so", async () => {
    const outcome = await sendMagicLink(auth, " Link@Example.com ", headers());
    expect(outcome.to).toBe("/session/new?sent=1");
    expect(sent[0]?.to).toBe("link@example.com");
    expect(sent[0]?.subject).toBe("Your SITUATION magic link");
  });

  it("a mail that fails to send goes back with try again later, not a 500", async () => {
    const broken = createAuth({
      db,
      sendMail: async () => {
        throw new Error("EAUTH");
      },
      baseURL: "http://localhost:3000",
      secret: "test-secret-that-is-long-enough-for-better-auth",
      now: () => now,
    });
    expect(
      (await sendMagicLink(broken, "fail@example.com", headers())).to,
    ).toBe("/session/new?error=later");
    expect(
      (
        await passwordSignIn(
          broken,
          db,
          "fail-pw@example.com",
          "long enough",
          headers(),
        )
      ).to,
    ).toBe("/session/new?error=later");
  });

  it("the magic link form sends nothing for a bad email and still says sent", async () => {
    const outcome = await sendMagicLink(auth, "not-an-email", headers());
    expect(outcome.to).toBe("/session/new?sent=1");
    expect(sent).toEqual([]);
  });

  it("a new email with a password signs up and waits for the confirm email", async () => {
    const outcome = await passwordSignIn(
      auth,
      db,
      "new@example.com",
      "correct horse",
      headers(),
    );
    expect(outcome.to).toBe("/session/new?sent=confirm");
    expect(sent[0]?.subject).toBe(
      "Confirm your email: 7 days live on SITUATION",
    );
    expect(await find("new@example.com")).toBeTruthy();
  });

  it("the email goes back in a short-lived httpOnly cookie, never in the URL", async () => {
    const outcome = await passwordSignIn(
      auth,
      db,
      "short@example.com",
      "short",
      headers(),
    );
    expect(outcome.to).not.toContain("example");
    expect(outcome.cookies).toEqual([
      "flash_email=short%40example.com; Path=/; Max-Age=60; HttpOnly; SameSite=Lax; Secure",
    ]);
    expect(readFlashEmail("short%40example.com")).toBe("short@example.com");
    expect(readFlashEmail("%E0%A4%A")).toBe("");
    expect(clearFlashEmailCookie).toContain("Max-Age=0");
  });

  it("a short password or a bad email is sent back with the reason", async () => {
    expect(
      (await passwordSignIn(auth, db, "short@example.com", "short", headers()))
        .to,
    ).toBe("/session/new?error=short");
    expect(
      (await passwordSignIn(auth, db, "nope", "long enough", headers())).to,
    ).toBe("/session/new?error=email");
  });

  it("an unconfirmed person with the right password gets the confirm email again", async () => {
    await passwordSignIn(
      auth,
      db,
      "again@example.com",
      "right pass",
      headers(),
    );
    sent.length = 0;
    const outcome = await passwordSignIn(
      auth,
      db,
      "again@example.com",
      "right pass",
      headers(),
    );
    expect(outcome.to).toBe("/session/new?sent=confirm");
    expect(sent[0]?.subject).toBe(
      "Confirm your email: 7 days live on SITUATION",
    );
  });

  it("the confirm link of a sign-up someone else made does not keep their password", async () => {
    await passwordSignIn(
      auth,
      db,
      "victim@example.test",
      "attackerpass1",
      headers(),
    );
    const url = sent[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const confirmed = await auth.handler(new Request(url));
    expect(confirmed.headers.getSetCookie().join(";")).toContain(
      "session_token",
    );
    expect((await find("victim@example.test"))?.access).toBe("free_week");
    const attacker = await passwordSignIn(
      auth,
      db,
      "victim@example.test",
      "attackerpass1",
      headers(),
    );
    expect(attacker.to).toBe("/session/new?error=credentials");
    expect(attacker.cookies.join(";")).not.toContain("session_token");
  });

  it("the confirm link opened in the browser that set the password keeps it", async () => {
    const signedUp = await passwordSignIn(
      auth,
      db,
      "owner@example.test",
      "ownerpass1",
      headers(),
    );
    const cookie = signedUp.cookies.map((c) => c.split(";")[0]).join("; ");
    expect(cookie).toContain("password_setter=");
    const url = sent[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    const confirmed = await auth.handler(
      new Request(url, { headers: { cookie } }),
    );
    expect(confirmed.headers.getSetCookie().join(";")).toContain(
      "last_sign_in=password",
    );
    const back = await passwordSignIn(
      auth,
      db,
      "owner@example.test",
      "ownerpass1",
      headers(),
    );
    expect(back.to).toBe("/desk");
    expect(back.cookies.join(";")).toContain("session_token");
  });

  it("a password_setter cookie made for another person proves nothing", async () => {
    await passwordSignIn(
      auth,
      db,
      "first@example.test",
      "firstpass1",
      headers(),
    );
    const forged = await passwordSignIn(
      auth,
      db,
      "second@example.test",
      "secondpass1",
      headers(),
    );
    const cookie = forged.cookies.map((c) => c.split(";")[0]).join("; ");
    const url = sent[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    await auth.handler(new Request(url, { headers: { cookie } }));
    const attacker = await passwordSignIn(
      auth,
      db,
      "first@example.test",
      "firstpass1",
      headers(),
    );
    expect(attacker.to).toBe("/session/new?error=credentials");
  });

  it("a confirmed person signs in with a session cookie, and a wrong password is turned away", async () => {
    await passwordSignIn(auth, db, "pw@example.com", "right pass", headers());
    await db
      .update(people)
      .set({ emailVerified: true, confirmedAt: now })
      .where(eq(people.email, "pw@example.com"));
    const outcome = await passwordSignIn(
      auth,
      db,
      "PW@example.com",
      "right pass",
      headers(),
    );
    expect(outcome.to).toBe("/desk");
    expect(outcome.cookies.join(";")).toContain("session_token");
    expect(outcome.cookies.join(";")).toContain("last_sign_in=password");
    const wrong = await passwordSignIn(
      auth,
      db,
      "pw@example.com",
      "wrong pass",
      headers(),
    );
    expect(wrong).toEqual({
      to: "/session/new?error=credentials",
      cookies: [flashEmailCookie("pw@example.com")],
    });
    const cookie = outcome.cookies[0]?.split(";")[0] ?? "";
    const out = await signOut(auth, new Headers({ cookie }));
    expect(out.to).toBe("/");
    expect(out.cookies.join(";")).toMatch(/session_token=;/);
  });

  it("turning Situation Daily back on subscribes and confirms the person", async () => {
    await passwordSignIn(
      auth,
      db,
      "daily@example.com",
      "right pass",
      headers(),
    );
    const person = await find("daily@example.com");
    if (!person) throw new Error("no person");
    expect(await resubscribe(db, person.id, now)).toBe(true);
    expect(await find("daily@example.com")).toMatchObject({
      dailySubscribed: true,
      unsubscribedAt: null,
      confirmedAt: now,
    });
    expect(await resubscribe(db, "missing", now)).toBe(false);
  });
});
