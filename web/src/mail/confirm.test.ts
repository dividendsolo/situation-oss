import { describe, expect, it } from "vitest";
import { renderConfirm } from "./confirm";
import golden from "./confirm.fixture.json";

const url = "http://example.com/sign-up/TOK123";
const mail = renderConfirm({
  url,
  baseURL: "http://example.com",
  unsubscribeToken: "unsubtok",
});
const link =
  "http://example.com/sign-up/TOK123?utm_campaign=confirm&utm_medium=confirm&utm_source=email";
const unsubscribeUrl =
  "http://example.com/join/unsubscribe/unsubtok?utm_campaign=confirm&utm_medium=confirm&utm_source=email";

describe("the confirm email", () => {
  it("matches the Rails email, byte for byte", () => {
    expect(mail.subject).toBe(golden.subject);
    expect(mail.text).toBe(golden.text);
    expect(mail.html).toBe(golden.html);
  });

  it("carries the amber bar, the skin and production's words in both parts", () => {
    for (const words of [
      "7 DAYS LIVE // NO CARD",
      "CONFIRM YOUR EMAIL",
      "Your week on the desk starts here.",
      "Confirm your email and every situation goes live for 7 days: the map, the wire and the streams, as they are reported. No card.",
      "Your 7 days run live in the browser you click this in. If you did not sign up, ignore this email.",
    ]) {
      expect(mail.html).toContain(words);
      expect(mail.text).toContain(words);
    }
    expect(mail.html).toContain('bgcolor="#f5b842"');
    expect(mail.html).toContain("SITUATION · DIVIDEND SOLO");
  });

  it("the button carries the working confirm URL, and the footer the unsubscribe link", () => {
    const href = link.replace(/&/g, "&amp;");
    expect(mail.html).toMatch(
      new RegExp(
        `<a [^>]*href="${href.replace(/[?.]/g, "\\$&")}"[^>]*>Start my 7 days</a>`,
      ),
    );
    expect(mail.text).toContain(`Start my 7 days:\n${link}`);
    expect(mail.text).toContain(`Unsubscribe in one click:\n${unsubscribeUrl}`);
    expect(mail.html).toContain(
      `href="${unsubscribeUrl.replace(/&/g, "&amp;")}" style="display:inline-block;padding:6px 0;color:#8b919a;text-decoration:none;">UNSUBSCRIBE</a>`,
    );
  });

  it("sets List-Unsubscribe to the reader's one-click unsubscribe URL", () => {
    expect(mail.headers["List-Unsubscribe"]).toBe(golden.list_unsubscribe);
    expect(mail.headers["List-Unsubscribe"]).toBe(`<${unsubscribeUrl}>`);
  });
});
