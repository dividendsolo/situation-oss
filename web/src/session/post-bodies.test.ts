import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "@/auth/auth";
import type { Mail } from "@/mail/mailer";
import { testDatabase } from "@/test/database";

const base = "http://localhost:3472";
const sent: Mail[] = [];
const now = new Date("2026-10-12T14:05:00Z");
let db: Awaited<ReturnType<typeof testDatabase>>;
let auth: ReturnType<typeof createAuth>;

vi.mock("@/auth/server", () => ({ getAuth: () => auth }));
vi.mock("@/db/server", () => ({ getDb: () => db }));

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL: base,
    secret: "test-secret-that-is-long-enough-for-better-auth",
    now: () => now,
  });
});

beforeEach(() => {
  sent.length = 0;
});

const post = (path: string, init: RequestInit) =>
  new Request(`${base}${path}`, {
    ...init,
    method: "POST",
    headers: { Origin: base, ...(init.headers as Record<string, string>) },
  });

const json = (path: string) =>
  post(path, {
    headers: { "content-type": "application/json" },
    body: '{"email_address":"json@example.com"}',
  });

const none = (path: string) => post(path, {});

const multipart = (path: string) =>
  post(path, {
    headers: { "content-type": "multipart/form-data; boundary=xyz" },
    body: '--xyz\r\nContent-Disposition: form-data; name="email_address"\r\n\r\n',
  });

const form = (path: string, fields: Record<string, string>) =>
  post(path, {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });

const notForms: [string, (path: string) => Request][] = [
  ["a JSON body", json],
  ["an empty body", none],
  ["a malformed multipart body", multipart],
];

describe("POST /session", () => {
  for (const [name, request] of notForms) {
    it(`${name} goes back to sign-in for a missing email, not a 500`, async () => {
      const { POST } = await import("@/app/session/route");
      const response = await POST(request("/session"));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        `${base}/session/new?error=email`,
      );
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(sent).toEqual([]);
    });
  }

  it("a form still signs a new person up and asks for the confirm email", async () => {
    const { POST } = await import("@/app/session/route");
    const response = await POST(
      form("/session", {
        email_address: "body@example.com",
        password: "a long enough one",
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `${base}/session/new?sent=confirm`,
    );
    expect(sent[0]?.to).toBe("body@example.com");
  });
});

describe("POST /passwords", () => {
  for (const [name, request] of notForms) {
    it(`${name} goes back to sign-in for a blank email, not a 500`, async () => {
      const { POST } = await import("@/app/passwords/route");
      const response = await POST(request("/passwords"));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(`${base}/session/new`);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(sent).toEqual([]);
    });
  }

  it("a form still goes back to sign-in without mailing an unknown email", async () => {
    const { POST } = await import("@/app/passwords/route");
    const response = await POST(
      form("/passwords", { email_address: "nobody@example.com" }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${base}/session/new`);
    expect(sent).toEqual([]);
  });
});
