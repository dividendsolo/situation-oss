import { describe, expect, it } from "vitest";
import { renderReset, resetPasswordUrl } from "./reset";
import golden from "./reset.fixture.json";

const url = resetPasswordUrl("http://example.com/", "tok123");
const mail = renderReset({ url, baseURL: "http://example.com" });

describe("the password reset email", () => {
  it("matches the Rails email, byte for byte", () => {
    expect(mail.subject).toBe(golden.subject);
    expect(mail.text).toBe(golden.text);
    expect(mail.html).toBe(golden.html);
  });

  it("the button carries the reset link with the Rails UTM tags, no raw link under it, and so does the text twin", () => {
    expect(url).toBe(
      "http://example.com/passwords/tok123/edit?utm_campaign=password&utm_medium=password&utm_source=email",
    );
    const href = url.replace(/&/g, "&amp;");
    expect(mail.html).toMatch(
      new RegExp(
        `<a [^>]*href="${href.replace(/[?.]/g, "\\$&")}"[^>]*>Reset my password</a>`,
      ),
    );
    expect(mail.html).not.toContain(`>${href}</a>`);
    expect(mail.text).toContain(`Reset my password:\n${url}`);
  });

  it("the expiry in the bar and the body, the same words in the text twin, no unsubscribe", () => {
    for (const words of [
      "EXPIRES // 15 MINUTES",
      "PASSWORD RESET",
      "Set a new password.",
      "This link expires in 15 minutes.",
      "The magic link on the sign-in page is the easier way in: no password at all.",
    ]) {
      expect(mail.html).toContain(words);
      expect(mail.text).toContain(words);
    }
    expect(mail.html).not.toContain("UNSUBSCRIBE");
    expect(mail.text).toContain(
      "Privacy: http://example.com/privacy?utm_campaign=password&utm_medium=password&utm_source=email",
    );
  });
});
