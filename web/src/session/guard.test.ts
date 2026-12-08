import { describe, expect, it } from "vitest";
import { viewAsState } from "@/access/access";
import { changelogUnseen, freshDeploy } from "@/app/desk/behaviour/mast";
import { clientOf, crossSite, LIMITS, rateLimiter, sameSite } from "./guard";

const post = (headers: Record<string, string>) =>
  new Request("http://localhost:3466/session", { method: "POST", headers });

describe("the same-site check", () => {
  it("lets a post from the site itself through", () => {
    expect(sameSite(post({ origin: "http://localhost:3466" }))).toBe(true);
    expect(
      sameSite(
        post({ origin: "https://situation.dividendsolo.com" }),
        "https://situation.dividendsolo.com",
      ),
    ).toBe(true);
    expect(sameSite(post({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(sameSite(post({ referer: "http://localhost:3466/desk" }))).toBe(
      true,
    );
  });

  it("refuses a post from another site or with no sign of where it came from", () => {
    expect(sameSite(post({ origin: "https://evil.example" }))).toBe(false);
    expect(sameSite(post({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameSite(post({ referer: "https://evil.example/x" }))).toBe(false);
    expect(sameSite(post({}))).toBe(false);
  });

  it("answers a refusal with the 422 page Rails serves", async () => {
    const response = crossSite(post({ "x-nonce": "abc" }));
    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toBe(
      "text/html; charset=utf-8",
    );
    const html = await response.text();
    expect(html).toContain(
      "<title>That form went stale · SITUATION (422)</title>",
    );
    expect(html).toContain("That form");
    expect(html).toContain("went stale.");
    expect(html).toContain('<script nonce="abc">');
  });
});

describe("the rate limit", () => {
  it("allows 10 password tries in 3 minutes, then waits", () => {
    const allow = rateLimiter();
    for (let i = 0; i < 10; i++)
      expect(allow(LIMITS.signIn, "ip", i)).toBe(true);
    expect(allow(LIMITS.signIn, "ip", 11)).toBe(false);
    expect(allow(LIMITS.signIn, "other", 11)).toBe(true);
    expect(allow(LIMITS.signIn, "ip", 3 * 60 * 1000 + 1)).toBe(true);
  });

  it("allows 5 sign-ups and 5 magic links in 10 minutes", () => {
    const allow = rateLimiter();
    for (let i = 0; i < 5; i++) {
      expect(allow(LIMITS.signUp, "ip", i)).toBe(true);
      expect(allow(LIMITS.magicLink, "ip", i)).toBe(true);
    }
    expect(allow(LIMITS.signUp, "ip", 6)).toBe(false);
    expect(allow(LIMITS.magicLink, "ip", 6)).toBe(false);
  });
});

describe("the client key", () => {
  it("is the address the deploy proxy appended, not a spoofed first hop", () => {
    expect(clientOf(post({ "x-forwarded-for": "9.9.9.9, 203.0.113.5" }))).toBe(
      "203.0.113.5",
    );
    expect(
      clientOf(post({ "x-forwarded-for": "198.51.100.7, 203.0.113.5" })),
    ).toBe("203.0.113.5");
    expect(clientOf(post({ "x-forwarded-for": "203.0.113.5" }))).toBe(
      "203.0.113.5",
    );
  });

  it("counts two spoofed hops against the one client the proxy named", () => {
    const allow = rateLimiter();
    const key = (first: string) =>
      clientOf(post({ "x-forwarded-for": `${first}, 203.0.113.5` }));
    for (const first of [
      "9.9.9.9",
      "198.51.100.7",
      "1.1.1.1",
      "8.8.8.8",
      "4.4.4.4",
    ])
      expect(allow(LIMITS.signUp, key(first), 0)).toBe(true);
    expect(allow(LIMITS.signUp, key("5.5.5.5"), 1)).toBe(false);
  });

  it("gives each Cloudflare client its own bucket behind the tunnel", () => {
    const allow = rateLimiter();
    const key = (client: string) =>
      clientOf(
        post({ "x-forwarded-for": "172.18.0.1", "cf-connecting-ip": client }),
      );
    for (let i = 0; i < 5; i++)
      expect(allow(LIMITS.signUp, key("203.0.113.9"), 0)).toBe(true);
    expect(allow(LIMITS.signUp, key("203.0.113.9"), 1)).toBe(false);
    expect(allow(LIMITS.signUp, key("198.51.100.7"), 1)).toBe(true);
  });

  it("falls back to x-real-ip, then to local, with no forwarding header", () => {
    expect(clientOf(post({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientOf(post({}))).toBe("local");
  });
});

describe("the mast", () => {
  it("shows NEW BUILD only when the build changed since the last visit", () => {
    expect(freshDeploy("a", "b")).toBe(true);
    expect(freshDeploy("b", "b")).toBe(false);
    expect(freshDeploy(null, "b")).toBe(false);
  });

  it("the changelog dot shows for an unseen version for one hour", () => {
    expect(changelogUnseen("v2", "v1", null, 0)).toMatchObject({
      unseen: true,
    });
    expect(changelogUnseen("v2", "v2", null, 0).unseen).toBe(false);
    expect(
      changelogUnseen("v2", "v1", { v: "v2", t: 0 }, 60 * 60 * 1000 + 1),
    ).toMatchObject({ unseen: false, expired: true });
  });
});

describe("tester view", () => {
  it("only the four access states are accepted", () => {
    expect(viewAsState("week_over")).toBe("week_over");
    expect(viewAsState("admin")).toBeUndefined();
    expect(viewAsState(undefined)).toBeUndefined();
  });
});
