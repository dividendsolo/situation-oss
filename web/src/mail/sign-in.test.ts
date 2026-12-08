import { describe, expect, it } from "vitest";
import { renderSignIn } from "./sign-in";
import golden from "./sign-in.fixture.json";

const url = "http://example.com/sign-in/TOK123";
const mail = renderSignIn({ url, baseURL: "http://example.com" });
const link =
  "http://example.com/sign-in/TOK123?utm_campaign=signin&utm_medium=signin&utm_source=email";

describe("the magic link email", () => {
  it("matches the Rails email, byte for byte", () => {
    expect(mail.subject).toBe(golden.subject);
    expect(mail.text).toBe(golden.text);
    expect(mail.html).toBe(golden.html);
  });

  it("carries the amber bar, the skin and production's words in both parts", () => {
    for (const words of [
      "ONCE // 15 MINUTES",
      "MAGIC LINK",
      "Open the desk.",
      "Your magic link is below.",
      "It works once, for 15 minutes. If you did not ask for it, ignore this email.",
    ]) {
      expect(mail.html).toContain(words);
      expect(mail.text).toContain(words);
    }
    expect(mail.html).toContain('bgcolor="#f5b842"');
  });

  it("the button and the raw link both carry the working sign-in URL", () => {
    const href = link.replace(/&/g, "&amp;");
    expect(mail.html).toMatch(
      new RegExp(
        `<a [^>]*href="${href.replace(/[?.]/g, "\\$&")}"[^>]*>Open the desk</a>`,
      ),
    );
    expect(mail.html).toContain(`>${href}</a>`);
    expect(mail.text).toContain(`Open the desk:\n${link}`);
    expect(mail.html).not.toContain("UNSUBSCRIBE");
  });
});
