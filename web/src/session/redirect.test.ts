import { afterEach, describe, expect, it } from "vitest";
import { backTo, seeOther } from "./redirect";

const behindAProxy = (path: string) =>
  new Request(`http://a1b2c3d4e5f6:3000${path}`);

const before = process.env.BETTER_AUTH_URL;

afterEach(() => {
  if (before === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = before;
});

describe("a redirect from behind the proxy", () => {
  it("goes to the site the browser asked for, not the container's own name", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    const response = seeOther(behindAProxy("/session"), {
      to: "/session/new?error=email",
      cookies: [],
    });

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://situation.dividendsolo.com/session/new?error=email",
    );
  });

  it("keeps the request's own origin when the site has no name", () => {
    delete process.env.BETTER_AUTH_URL;

    const response = seeOther(behindAProxy("/session"), {
      to: "/desk",
      cookies: [],
    });

    expect(response.headers.get("location")).toBe(
      "http://a1b2c3d4e5f6:3000/desk",
    );
  });

  it("keeps the cookies it was given", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    const response = seeOther(behindAProxy("/session"), {
      to: "/desk",
      cookies: ["qa_view_as=live; Path=/"],
    });

    expect(response.headers.getSetCookie()).toEqual([
      "qa_view_as=live; Path=/",
    ]);
  });
});

describe("where the daily switch goes back to", () => {
  it("is the page the browser came from when it is this site", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    expect(
      backTo(behindAProxy("/daily"), "https://situation.dividendsolo.com/desk"),
    ).toBe("https://situation.dividendsolo.com/desk");
  });

  it("is the desk when the browser came from somewhere else", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    expect(backTo(behindAProxy("/daily"), "https://evil.example/desk")).toBe(
      "/desk",
    );
  });

  it("is the desk when there is no referer", () => {
    process.env.BETTER_AUTH_URL = "https://situation.dividendsolo.com";

    expect(backTo(behindAProxy("/daily"), null)).toBe("/desk");
  });
});
