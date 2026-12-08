import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FLASH_EMAIL } from "@/session/flash";
import ForgotPassword from "./page";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
  }),
}));

const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await ForgotPassword({ searchParams: Promise.resolve(query) }),
  );

const emailValue = (html: string) =>
  html
    .match(/<input[^>]*id="email_address"[^>]*>/)?.[0]
    .match(/value="([^"]*)"/)?.[1];

describe("/passwords/new", () => {
  beforeEach(() => jar.clear());

  it("prefills the email from the flash email cookie", async () => {
    jar.set(FLASH_EMAIL, encodeURIComponent("reset@example.com"));
    expect(emailValue(await render())).toBe("reset@example.com");
  });

  it("never reads the email from the URL", async () => {
    const html = await render({ email_address: "url@example.com" });
    expect(html).not.toContain("url@example.com");
    expect(emailValue(html) ?? "").toBe("");
  });

  it("shows the alert for a known error", async () => {
    expect(await render({ error: "later" })).toContain("Try again later.");
  });
});
