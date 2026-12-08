import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { accessFor } from "@/access/access";
import { clickFromKeyboard } from "./account-hold";
import { AccountMenu } from "./account-menu";

const css = readFileSync(
  join(import.meta.dirname, "..", "account.css"),
  "utf8",
).replace(/\s+/g, " ");

const rule = (selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return undefined;
  return css.slice(start + selector.length + 2, css.indexOf("}", start));
};

const now = new Date("2026-10-12T14:05:00Z");
const who = {
  id: "person-reader",
  email: "reader@example.com",
  access: "free_week" as const,
  freeWeekEndsAt: now,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: "token",
  hasPassword: true,
};

describe("the account menu opened and closed from the keyboard", () => {
  it("has no fade and no scale on the keyboard path", () => {
    const keyed = rule(".account-pop.is-keyed");
    expect(keyed).toContain("transition: none");
    expect(keyed).toContain("transform: none");
  });

  it("keeps the 150ms pop for a mouse click", () => {
    const pop = rule(".account-pop");
    expect(pop).toContain("opacity 150ms");
    expect(pop).toContain("transform 150ms");
    expect(css.indexOf(".account-pop.is-keyed {")).toBeGreaterThan(
      css.indexOf(".account-pop[hidden] {"),
    );
  });

  it("takes the keyboard path for a click from Enter or Space, the pop for a pointer click", () => {
    expect(clickFromKeyboard({ detail: 0 })).toBe(true);
    expect(clickFromKeyboard({ detail: 1 })).toBe(false);
    expect(clickFromKeyboard({ detail: 2 })).toBe(false);
  });

  it("starts on the pointer path, with the pop", () => {
    const html = renderToStaticMarkup(
      <AccountMenu person={who} access={accessFor(who, now)} />,
    );
    expect(html).toContain('class="account-pop"');
    expect(html).not.toContain("is-keyed");
  });
});
