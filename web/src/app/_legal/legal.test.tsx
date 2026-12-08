import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import { LEGAL_UPDATED } from "@/app/_legal/legal-doc";
import Privacy from "@/app/privacy/page";
import SignIn from "@/app/session/new/page";
import Terms from "@/app/terms/page";
import { loadContactEmail } from "@/config/situations";

const pages = { "/privacy": Privacy, "/terms": Terms };

function render(path: keyof typeof pages) {
  const Page = pages[path];
  return renderToStaticMarkup(<Page />);
}

function mainText(html: string) {
  const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1] ?? "";
  return main
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

describe("the legal pages", () => {
  it("a guest gets the privacy page", () => {
    const html = render("/privacy");
    expect(html).toMatch(/<h1>Privacy<\/h1>/);
    const contact = loadContactEmail();
    expect(contact).not.toBe("");
    for (const word of [
      "Resend",
      "Polar",
      "analytics.dividendsolo.com",
      "Polar order id",
      "The attribution cookie.",
      "joined to the visit that made it",
      "how far down each section of the front page a visitor scrolled",
      "The step cookie:",
      "unsubscribe",
      contact,
    ]) {
      expect(html).toContain(word);
    }
    expect(html).not.toContain("DataFast");
    expect(html).not.toContain("datafa.st");
  });

  it("a guest gets the terms page, with the 30-day shutdown notice", () => {
    const text = mainText(render("/terms"));
    expect(render("/terms")).toMatch(/<h1>Terms<\/h1>/);
    expect(text).toContain("30 days' notice");
    expect(text).toContain("sold in two plans");
    expect(text).not.toContain("$99");
    expect(text).toContain("once per email");
    expect(text).toContain("not analysis or advice");
    expect(text).toContain("It is no longer on sale");
    expect(text).toContain("renew until you cancel them in Polar");
    expect(text).toContain('"Lifetime" means for as long as Situation runs');
  });

  it("neither page uses the old term", () => {
    for (const path of ["/terms", "/privacy"] as const) {
      expect(render(path), `${path} copy`).not.toMatch(/for\s+life/i);
    }
  });

  it("neither page says anything about refunds", () => {
    for (const path of ["/terms", "/privacy"] as const) {
      expect(render(path), `${path} must not mention refunds`).not.toMatch(
        /refund/i,
      );
    }
  });

  it("the privacy page says the funnel pages record a replay that ends after 30 days", () => {
    const text = mainText(render("/privacy")).replace(/\s+/g, " ");
    for (const part of [
      "We also record session replays on the pages where we ask people to sign up or subscribe",
      "A replay holds the pages you loaded",
      "It never holds text you typed",
      "the same daily one-way identifier our visitor count uses",
      "Replays are kept for 30 days and then deleted",
    ]) {
      expect(text, part).toContain(part);
    }
  });

  it("the privacy page says what our own counter records for a purchase", () => {
    const text = mainText(render("/privacy")).replace(/\s+/g, " ");
    for (const line of [
      "it records each payment for a plan as the amount, the currency and Polar's order number, joined to the visit that made it",
      "The visitor cookie: a day, or until you clear it in your browser.",
      "so a payment made today can be joined to the visit that made it",
    ]) {
      expect(text, line).toContain(line);
    }
  });

  it("the copy keeps to the glossary", () => {
    for (const path of ["/terms", "/privacy"] as const) {
      expect(mainText(render(path)), `${path} copy`).not.toMatch(
        /\b(feed|dashboard|board|Bloomberg|free)\b/i,
      );
    }
  });

  it("each page shows the last updated date and a rail link per section", () => {
    for (const path of ["/terms", "/privacy"] as const) {
      const html = render(path);
      expect(html).toContain(`Last updated ${LEGAL_UPDATED}`);
      const rail = [...html.matchAll(/<a href="#([a-z]+)">/g)].map((m) => m[1]);
      const sections = [...html.matchAll(/<section id="([a-z]+)">/g)].map(
        (m) => m[1],
      );
      expect(rail).toEqual(sections);
      expect(rail).toHaveLength(6);
    }
  });

  it("both pages carry the byline that links to the author page", () => {
    for (const path of ["/terms", "/privacy"] as const) {
      expect(render(path), `${path} byline`).toMatch(
        /By <a[^>]*href="\/about"[^>]*>James<\/a>/,
      );
    }
  });

  it("the sign-in page links both pages in its footer", async () => {
    const page = await SignIn({ searchParams: Promise.resolve({}) });
    const footer =
      renderToStaticMarkup(page).match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "";
    expect(footer).toContain('href="/privacy"');
    expect(footer).toContain('href="/terms"');
  });
});
