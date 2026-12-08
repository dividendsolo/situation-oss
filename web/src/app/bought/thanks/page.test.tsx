import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import type { Visitor } from "@/desk/visitor";
import Bought from "./page";

const landingCss = readFileSync(
  new URL("../../landing/landing.css", import.meta.url),
  "utf8",
);

const globalsCss = readFileSync(
  new URL("../../globals.css", import.meta.url),
  "utf8",
);

const rule = (selector: string) => {
  const start = landingCss.indexOf(`${selector} {`);
  if (start < 0) return "";
  return landingCss.slice(start, landingCss.indexOf("}", start));
};

type Entrance = { element: string; style: string };

const entrances = (html: string): Entrance[] =>
  [...html.matchAll(/<([a-z0-9]+)[^>]*\bthanks-in\b[^>]*>/g)].map((tag) => ({
    element: tag[1],
    style: tag[0].match(/style="([^"]*)"/)?.[1] ?? "none",
  }));

const status: Entrance = { element: "div", style: "--rise:0px;--dur:400ms" };
const lead: Entrance = { element: "h1", style: "none" };
const note: Entrance = {
  element: "p",
  style: "--delay:80ms;--rise:8px;--dur:500ms",
};
const cta: Entrance = {
  element: "div",
  style: "--delay:140ms;--rise:6px;--dur:500ms",
};
const ctaLink: Entrance = { element: "a", style: cta.style };

const PRESS = [
  "transition-transform",
  "duration-[160ms]",
  "ease-[var(--ease-out)]",
  "active:scale-[0.97]",
  "motion-reduce:transition-none",
  "motion-reduce:active:scale-100",
  "motion-reduce:active:brightness-[0.92]",
];

const amberCtas = (html: string) =>
  [...html.matchAll(/<a [^>]*class="([^"]*)"/g)]
    .map((match) => match[1])
    .filter((classes) => classes.split(/\s+/).includes("bg-amber"));

const ghostSignIns = (html: string) =>
  [...html.matchAll(/<a [^>]*class="[^"]*"[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes('href="/session/new"'))
    .filter((tag) => !tag.includes("bg-amber"))
    .map((tag) => tag.match(/class="([^"]*)"/)?.[1] ?? "");

const now = new Date("2026-10-16T12:00:00Z");

const guest: Visitor = {
  person: null,
  access: accessFor(null, now),
  tester: false,
  viewAs: null,
};

const buyerPerson = {
  id: "person-paid",
  email: "paid@example.com",
  access: "lifetime" as const,
  freeWeekEndsAt: null,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: "tok",
  hasPassword: true,
};

const buyer: Visitor = {
  person: buyerPerson,
  access: accessFor(buyerPerson, now),
  tester: false,
  viewAs: null,
};

const subscriberPerson = {
  ...buyerPerson,
  access: "subscription" as const,
  subscriptionEndsAt: new Date("2026-11-16T04:00:00Z"),
};

const subscriber: Visitor = {
  person: subscriberPerson,
  access: accessFor(subscriberPerson, now),
  tester: false,
  viewAs: null,
};

let visitor: Visitor = guest;

vi.mock("@/desk/visitor", () => ({
  currentVisitor: async () => visitor,
}));

const render = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(await Bought({ searchParams: Promise.resolve(query) }));

describe("/bought/thanks", () => {
  beforeEach(() => {
    visitor = guest;
  });

  it("a browser sent a magic link is told to check its email", async () => {
    const html = await render({ check: "email" });
    expect(html).toContain("ACCESS GRANTED // CHECK YOUR EMAIL");
    expect(html).toContain("Check your email to sign in.");
    expect(html).not.toContain("This browser is live now.");
  });

  it("the signed-in buyer's browser is live", async () => {
    visitor = buyer;
    const html = await render({ check: "email" });
    expect(html).toContain("ACCESS GRANTED // LIFETIME ACCESS");
    expect(html).toContain("This browser is live now.");
    expect(html).not.toContain("Check your email");
  });

  it("without a buyer or a sent link the payment is still confirming", async () => {
    const html = await render();
    expect(html).toContain("PAYMENT RECEIVED // CONFIRMING WITH POLAR");
  });

  it("shows the site header in every state", async () => {
    const states: [Visitor, Record<string, string>, string][] = [
      [guest, {}, "PAYMENT RECEIVED // CONFIRMING WITH POLAR"],
      [guest, { check: "email" }, "ACCESS GRANTED // CHECK YOUR EMAIL"],
      [buyer, { check: "email" }, "ACCESS GRANTED // LIFETIME ACCESS"],
    ];
    for (const [state, query, bar] of states) {
      visitor = state;
      const html = await render(query);
      expect(html).toContain(bar);
      expect(html).toContain('aria-label="SITUATION, home"');
      expect(html).toContain('aria-label="Site"');
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/terms"');
    }
  });

  it("a guest sees SIGN IN in the header", async () => {
    const html = await render();
    expect(html).toContain('aria-label="Site"');
    expect(html).toContain('href="/session/new"');
    expect(html).toContain(">Sign in</a>");
    expect(html).not.toContain("LIFETIME ACCESS</span>");
  });

  it("the buyer sees the LIFETIME ACCESS pill, not SIGN IN", async () => {
    visitor = buyer;
    const html = await render();
    expect(html).toContain("LIFETIME ACCESS</span>");
    expect(html).not.toContain('href="/session/new"');
  });

  it("a subscriber is live, and the page says which plan it is", async () => {
    visitor = subscriber;
    const html = await render();
    expect(html).toContain("ACCESS GRANTED // LIVE ACCESS");
    expect(html).toMatch(/You(?:&#x27;|')re live\./);
    expect(html).toContain(
      'TERM <b class="font-normal text-text">SUBSCRIPTION</b>',
    );
    expect(html).toContain("Live until November 15.");
    expect(html).toContain("LIVE ACCESS</span>");
  });

  it("the buyer's copy says lifetime access, never the old term", async () => {
    visitor = buyer;
    const html = await render();
    expect(html).toContain("You have lifetime access.");
    expect(html).toContain("Lifetime means for as long as Situation runs.");
    expect(html).not.toMatch(/for\s+life/i);
  });

  it("the headline wears the site's big-headline style in every state", async () => {
    const states: [Visitor, Record<string, string>][] = [
      [guest, {}],
      [guest, { check: "email" }],
      [buyer, {}],
    ];
    for (const [state, query] of states) {
      visitor = state;
      const html = await render(query);
      expect(
        html.match(/<h1 class="site-display site-big text-text[^"]*">/g) ?? [],
      ).toHaveLength(1);
    }
  });

  it("each state enters as one wave: status, heading, note, then the CTA", async () => {
    const states: [Visitor, Record<string, string>, Entrance[]][] = [
      [buyer, {}, [status, lead, note, cta]],
      [subscriber, {}, [status, lead, note, cta]],
      [guest, { check: "email" }, [status, lead, note, cta, ctaLink]],
      [guest, {}, [status, lead, note, cta, ctaLink]],
    ];
    for (const [state, query, wave] of states) {
      visitor = state;
      expect(entrances(await render(query))).toEqual(wave);
    }
  });

  it("presses the amber CTA in every state, by light alone under reduced motion", async () => {
    const states: [Visitor, Record<string, string>][] = [
      [buyer, {}],
      [subscriber, {}],
      [guest, { check: "email" }],
      [guest, {}],
    ];
    for (const [state, query] of states) {
      visitor = state;
      const ctas = amberCtas(await render(query));
      expect(ctas, JSON.stringify(query)).toHaveLength(1);
      for (const token of PRESS) expect(ctas[0]).toContain(token);
    }
  });

  it("presses the header's Sign in link in every state that shows it", async () => {
    const states: [Visitor, Record<string, string>][] = [
      [guest, {}],
      [guest, { check: "email" }],
    ];
    for (const [state, query] of states) {
      visitor = state;
      const links = ghostSignIns(await render(query));
      expect(links, JSON.stringify(query)).toHaveLength(1);
      for (const token of PRESS) expect(links[0]).toContain(token);
    }
  });

  it("leaves the bar, the header and the page container still", async () => {
    const html = await render({ check: "email" });
    expect(html).not.toMatch(/<header[^>]*thanks-in/);
    expect(html).not.toMatch(/<main[^>]*thanks-in/);
    expect(html).not.toMatch(/<p class="bg-amber[^>]*thanks-in/);
  });

  it("the headline's face and size resolve outside the landing shell", () => {
    expect(rule(".site-display")).toContain("font-family: var(--font-display)");
    expect(globalsCss).toContain("--font-display:");
    expect(rule(".site-big")).toContain("font-size: 84px");
    expect(rule(":root")).toContain("--s-display: var(--font-display)");
  });
});
