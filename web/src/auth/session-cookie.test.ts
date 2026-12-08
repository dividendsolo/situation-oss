import { getSessionCookie } from "better-auth/cookies";
import { describe, expect, it } from "vitest";
import {
  carriesSession,
  heldSessionCookies,
  renewedSessionCookies,
  SESSION_COOKIE_NAMES,
  sessionCookies,
  withSessionCookies,
} from "./session-cookie";

const headers = (cookie: string) => new Headers({ cookie });

describe("the cookies that mean a visitor is signed in", () => {
  it("is every name Better Auth reads a session token from", () => {
    for (const name of SESSION_COOKIE_NAMES) {
      expect(getSessionCookie(headers(`${name}=the-token`))).toBe("the-token");
    }
  });

  it("carries a session for a jar that holds one, in any of its names", () => {
    for (const name of SESSION_COOKIE_NAMES) {
      expect(carriesSession((held) => held === name)).toBe(true);
    }
  });

  it("carries none for a jar without a session", () => {
    expect(carriesSession(() => false)).toBe(false);
    expect(carriesSession((held) => held === "acquisition")).toBe(false);
    expect(carriesSession((held) => held === "qa_view_as")).toBe(false);
  });

  it("keeps only the session cookies out of a response's own", () => {
    const setCookies = [
      "acquisition=first-touch; Max-Age=7776000; Path=/",
      "better-auth.session_token=the-token.signature; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax",
      "last_sign_in=password; Max-Age=2592000; Path=/",
    ];
    expect(sessionCookies(setCookies)).toEqual([setCookies[1]]);
    expect(sessionCookies([])).toEqual([]);
  });

  it("hands those cookies back on the response the page answers with", () => {
    const response = withSessionCookies(new Response("{}"), [
      "better-auth.session_token=the-token.signature; Max-Age=604800; Path=/; HttpOnly",
    ]);
    expect(response.headers.getSetCookie()).toEqual([
      "better-auth.session_token=the-token.signature; Max-Age=604800; Path=/; HttpOnly",
    ]);
    expect(
      withSessionCookies(new Response("{}"), []).headers.getSetCookie(),
    ).toEqual([]);
  });

  it("reads the session cookie the browser is holding", () => {
    expect(
      heldSessionCookies(
        "acquisition=first-touch; better-auth.session_token=the-token.signature; qa_view_as=guest",
      ),
    ).toEqual([
      { name: "better-auth.session_token", value: "the-token.signature" },
    ]);
    expect(
      heldSessionCookies("__Secure-better-auth.session_token=the-token"),
    ).toEqual([
      { name: "__Secure-better-auth.session_token", value: "the-token" },
    ]);
    expect(heldSessionCookies("acquisition=first-touch")).toEqual([]);
    expect(heldSessionCookies(null)).toEqual([]);
  });

  it("writes the held cookie back with the life the session has left", () => {
    const now = new Date("2026-10-07T13:00:00Z");
    expect(
      renewedSessionCookies(
        "better-auth.session_token=the-token.signature",
        new Date("2026-10-14T13:00:00Z"),
        now,
      ),
    ).toEqual([
      "better-auth.session_token=the-token.signature; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax",
    ]);
    expect(
      renewedSessionCookies(
        "__Secure-better-auth.session_token=the-token.signature",
        new Date("2026-10-08T13:00:00Z"),
        now,
      ),
    ).toEqual([
      "__Secure-better-auth.session_token=the-token.signature; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax; Secure",
    ]);
    expect(
      renewedSessionCookies(
        "better-auth-session_token=the-token.signature",
        now,
        now,
      )[0],
    ).toContain("Max-Age=0");
    expect(renewedSessionCookies("acquisition=first-touch", now, now)).toEqual(
      [],
    );
  });
});
