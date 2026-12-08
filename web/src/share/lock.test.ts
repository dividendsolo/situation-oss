import { beforeAll, describe, expect, it } from "vitest";
import {
  guestNowOf,
  guestShows,
  lineIsOpen,
  rowToken,
  shareToken,
  tokenForLine,
  tokenOpens,
} from "./lock";

const SECRET = "lock-test-secret";

const now = new Date("2026-10-26T12:00:00Z");

const ago = (minutes: number) => new Date(now.getTime() - minutes * 60 * 1000);

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = SECRET;
});

describe("the share token", () => {
  it("is minted from the line and the site's secret", () => {
    expect(shareToken("42", SECRET)).toBe(shareToken("42", SECRET));
    expect(shareToken("42", SECRET)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(shareToken("42", SECRET)).not.toBe(shareToken("43", SECRET));
    expect(shareToken("42", SECRET)).not.toBe(
      shareToken("42", `${SECRET}-rotated`),
    );
  });

  it("opens only the line it was minted for", () => {
    expect(tokenOpens("42", shareToken("42", SECRET), SECRET)).toBe(true);
    expect(tokenOpens("43", shareToken("42", SECRET), SECRET)).toBe(false);
    expect(
      tokenOpens("42", shareToken("42", `${SECRET}-rotated`), SECRET),
    ).toBe(false);
  });

  it("refuses a token that is empty, short or junk", () => {
    for (const token of [null, "", "nope", "a".repeat(22), "0".repeat(22)]) {
      expect(tokenOpens("42", token, SECRET)).toBe(false);
    }
  });

  it("reads the site's secret from the environment", () => {
    expect(shareToken("42")).toBe(shareToken("42", SECRET));
  });
});

describe("the guest hour's lock", () => {
  it("counts a line inside the hour as fresh and an older one as read", () => {
    const guestNow = guestNowOf(now);
    expect(guestShows(ago(61), guestNow)).toBe(true);
    expect(guestShows(ago(60), guestNow)).toBe(true);
    expect(guestShows(ago(30), guestNow)).toBe(false);
    expect(guestShows(ago(1), guestNow)).toBe(false);
  });

  it("opens a fresh line for its token and for a reader whose clock is live", () => {
    const fresh = { id: "7", at: ago(5) };
    const guest = { readerNow: guestNowOf(now), token: null };
    expect(lineIsOpen(fresh, guest)).toBe(false);
    expect(
      lineIsOpen(fresh, { ...guest, token: shareToken("7", SECRET) }),
    ).toBe(true);
    expect(lineIsOpen(fresh, { readerNow: now, token: null })).toBe(true);
  });

  it("opens an older line for everyone", () => {
    const old = { id: "7", at: ago(90) };
    expect(lineIsOpen(old, { readerNow: guestNowOf(now), token: null })).toBe(
      true,
    );
  });

  it("hands the card a token only when it opens the line", () => {
    expect(tokenForLine({ id: "7" }, shareToken("7", SECRET))).toBe(
      shareToken("7", SECRET),
    );
    expect(tokenForLine({ id: "7" }, shareToken("8", SECRET))).toBeNull();
    expect(tokenForLine({ id: "7" }, null)).toBeNull();
  });
});

describe("the token a desk row carries", () => {
  it("is minted for a live reader only while the guest clock hides the line", () => {
    expect(rowToken({ id: "7", at: ago(5) }, { live: true, now })).toBe(
      shareToken("7", SECRET),
    );
    expect(rowToken({ id: "7", at: ago(61) }, { live: true, now })).toBeNull();
    expect(rowToken({ id: "7", at: ago(5) }, { live: false, now })).toBeNull();
    expect(rowToken({ id: "7", at: ago(61) }, { live: false, now })).toBeNull();
  });
});
