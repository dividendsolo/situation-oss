import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import { AccountMenu } from "./account-menu";

const now = new Date("2026-10-12T14:05:00Z");

const person = (hasPassword: boolean) => ({
  id: "person-reader",
  email: "reader@example.com",
  access: "free_week" as const,
  freeWeekEndsAt: now,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: "token",
  hasPassword,
});

const render = (hasPassword: boolean) => {
  const who = person(hasPassword);
  return renderToStaticMarkup(
    <AccountMenu person={who} access={accessFor(who, now)} />,
  );
};

describe("AccountMenu", () => {
  it("offers Change password to a person with a password", () => {
    const html = render(true);
    expect(html).toContain("Change password");
    expect(html).toContain('href="/passwords/new"');
    expect(html).toMatch(
      /<a[^>]*data-account-item[^>]*href="\/passwords\/new"[^>]*>Change password<\/a>/,
    );
  });

  it("keeps Change password between Situation Daily and Sign out", () => {
    const html = render(true);
    const daily = html.indexOf("Situation Daily");
    const change = html.indexOf("Change password");
    const out = html.indexOf("Sign out");
    expect(daily).toBeGreaterThan(-1);
    expect(change).toBeGreaterThan(daily);
    expect(out).toBeGreaterThan(change);
  });

  it("hides Change password from a magic-link-only person", () => {
    const html = render(false);
    expect(html).not.toContain("Change password");
    expect(html).not.toContain("/passwords/new");
  });

  it("says the menu is where a Get it live click came from", () => {
    expect(render(true)).toContain('data-get-it-live="account-menu"');
  });
});
