import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/auth/auth";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import { testDatabase } from "@/test/database";

const baseURL = "http://localhost:3478";
const secret = "test-secret-that-is-long-enough-for-better-auth";
const MAGIC_IP = "203.0.113.7";
const SIGN_UP_IP = "203.0.113.8";
const VERIFY_IP = "203.0.113.9";
const OTHER_IP = "203.0.113.10";
const SIGN_IN_IP = "203.0.113.11";
const SPELL_IP = "203.0.113.12";

const sent: Mail[] = [];
let db: AnyDatabase;
let auth: ReturnType<typeof createAuth>;

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL,
    secret,
  });
});

beforeEach(() => {
  sent.length = 0;
});

const post = (path: string, body: unknown, ip: string) =>
  auth.handler(
    new Request(`${baseURL}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: baseURL,
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(body),
    }),
  );

const postAll = async (path: string, bodies: unknown[], ip: string) => {
  const statuses: number[] = [];
  for (const body of bodies) statuses.push((await post(path, body, ip)).status);
  return statuses;
};

const addresses = (count: number, name: string) =>
  Array.from(
    { length: count },
    (_, index) => `${name}${index + 1}@example.com`,
  );

describe("the direct Better Auth mail routes", () => {
  it("refuse a sixth magic link from one IP in ten minutes, after five mails", async () => {
    const emails = addresses(6, "link");

    expect(
      await postAll(
        "/sign-in/magic-link",
        emails.map((email) => ({ email })),
        MAGIC_IP,
      ),
    ).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent.map((mail) => mail.to)).toEqual(emails.slice(0, 5));

    expect(
      (
        await post(
          "/sign-in/magic-link",
          { email: "elsewhere@example.com" },
          OTHER_IP,
        )
      ).status,
    ).toBe(200);
    expect(sent).toHaveLength(6);
  });

  it("refuse a sixth sign-up from one IP in ten minutes, after five mails", async () => {
    const emails = addresses(6, "signup");

    expect(
      await postAll(
        "/sign-up/email",
        emails.map((email) => ({ email, password: "correct horse", name: "" })),
        SIGN_UP_IP,
      ),
    ).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent.map((mail) => mail.to)).toEqual(emails.slice(0, 5));
  });

  it("refuse an eleventh password try from one IP in three minutes", async () => {
    const body = { email: "nobody@example.com", password: "wrong password" };

    expect(
      await postAll("/sign-in/email", Array(10).fill(body), SIGN_IN_IP),
    ).toEqual(Array(10).fill(401));
    expect((await post("/sign-in/email", body, SIGN_IN_IP)).status).toBe(429);
    expect(sent).toEqual([]);
  });

  it("refuse a sixth confirm mail from one IP in ten minutes, after five mails", async () => {
    await db.insert(people).values({
      id: "unverified-1",
      email: "unverified@example.com",
      emailVerified: false,
      access: "none",
      unsubscribeToken: "unverified-token",
    });
    const body = { email: "unverified@example.com" };

    expect(
      await postAll("/send-verification-email", Array(6).fill(body), VERIFY_IP),
    ).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent.map((mail) => mail.to)).toEqual(
      Array(5).fill("unverified@example.com"),
    );
  });

  it("has no other spelling of those paths that reaches the endpoint", async () => {
    const body = { email: "spelled@example.com" };

    for (const path of [
      "//sign-in/magic-link",
      "/SIGN-IN/MAGIC-LINK",
      "/sign-in/magic-link/",
      "/sign-in/%6dagic-link",
    ]) {
      expect((await post(path, body, SPELL_IP)).status, path).toBe(404);
    }
    expect(sent).toEqual([]);

    expect(
      await postAll("/sign-in/magic-link", Array(5).fill(body), SPELL_IP),
    ).toEqual(Array(5).fill(200));
    expect(
      (await post("/sign-in/magic-link/../magic-link", body, SPELL_IP)).status,
    ).toBe(429);
  });

  it("leave the other auth endpoints alone", async () => {
    const response = await auth.handler(
      new Request(`${baseURL}/api/auth/get-session`, {
        headers: { origin: baseURL },
      }),
    );
    expect(response.status).toBe(200);
  });
});
