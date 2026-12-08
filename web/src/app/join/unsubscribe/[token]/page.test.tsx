import { eq } from "drizzle-orm";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { people } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { testDatabase } from "@/test/database";
import Unsubscribed from "./page";

const TOKEN = "subscribe-token";
const now = new Date("2026-10-19T12:00:00Z");

const guest: Visitor = {
  person: null,
  access: accessFor(null, now),
  tester: false,
  viewAs: null,
};

const readerPerson = {
  id: "person-reader",
  email: "reader@example.com",
  access: "lifetime" as const,
  freeWeekEndsAt: null,
  subscriptionEndsAt: null,
  confirmedAt: now,
  dailySubscribed: true,
  unsubscribeToken: TOKEN,
  hasPassword: true,
};

const reader: Visitor = {
  person: readerPerson,
  access: accessFor(readerPerson, now),
  tester: false,
  viewAs: null,
};

const PRESS = [
  "transition-transform",
  "duration-[var(--press-duration)]",
  "ease-[var(--ease-out)]",
  "active:scale-[var(--press-scale)]",
  "motion-reduce:transition-none",
  "motion-reduce:active:scale-100",
  "motion-reduce:active:brightness-[var(--press-brightness)]",
];

const pressOf = (classes: string) =>
  classes.split(/\s+/).filter((token) => PRESS.includes(token));

const linkClasses = (html: string) =>
  [...html.matchAll(/<a [^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(
    (match) => ({ classes: match[1], text: match[2] }),
  );

const amberCtas = (html: string) =>
  linkClasses(html)
    .map((link) => link.classes)
    .filter((classes) => classes.split(/\s+/).includes("bg-amber"));

const signInLinks = (html: string) =>
  linkClasses(html)
    .filter((link) => link.text === "Sign in")
    .map((link) => link.classes);

let visitor: Visitor = guest;
let db: Awaited<ReturnType<typeof testDatabase>>;

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3472" }),
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", () => ({ currentVisitor: async () => visitor }));

beforeAll(async () => {
  db = await testDatabase();
});

const seed = async (token: string) => {
  await db.delete(people);
  await db.insert(people).values({
    id: "reader",
    email: readerPerson.email,
    emailVerified: true,
    confirmedAt: now,
    dailySubscribed: true,
    unsubscribeToken: token,
  });
};

const page = (token: string = TOKEN) =>
  Unsubscribed({ params: Promise.resolve({ token }) });

const rendered = async (result: Promise<ReactElement>) =>
  renderToStaticMarkup(await result);

const digestOf = async (result: Promise<unknown>) => {
  try {
    await result;
  } catch (error) {
    return String((error as { digest?: string }).digest ?? "");
  }
  return "";
};

describe("the unsubscribe page", () => {
  beforeEach(async () => {
    visitor = guest;
    await seed(TOKEN);
  });

  it("turns the daily email off and says so", async () => {
    const html = await rendered(page());
    expect(html).toContain("You have been unsubscribed.");
    expect(html).toContain("You will no longer receive the daily email.");
    expect(html).toContain("Back to the desk");
    const [row] = await db.select().from(people).where(eq(people.id, "reader"));
    expect(row?.dailySubscribed).toBe(false);
    expect(row?.unsubscribedAt).not.toBeNull();
  });

  it("renders inside the site page, header and footer", async () => {
    const html = await rendered(page());
    expect(html).toContain("UNSUBSCRIBED // NO MORE MORNING EMAIL");
    expect(html).toContain('aria-label="SITUATION, home"');
    expect(html).toContain('aria-label="Site"');
    expect(html).toContain('aria-label="Footer"');
    expect(html).toContain("SITUATION · DIVIDEND SOLO");
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="mailto:hello@dividendsolo.com"');
  });

  it("shows SIGN IN in the header when signed out", async () => {
    const html = await rendered(page());
    expect(html).toContain('href="/session/new"');
    expect(html).toContain(">Sign in</a>");
    expect(html).not.toContain("Account,");
  });

  it("shows the account menu when signed in", async () => {
    visitor = reader;
    const html = await rendered(page());
    expect(html).toContain('aria-label="Account, reader@example.com"');
    expect(html).not.toContain('href="/session/new"');
  });

  it("the headline wears the site's big-headline style", async () => {
    const html = await rendered(page());
    expect(
      html.match(/<h1 class="site-display site-big text-text">/g),
    ).toHaveLength(1);
    expect(html).not.toContain("text-5xl");
  });

  it("presses the amber CTA, by light alone under reduced motion", async () => {
    const ctas = amberCtas(await rendered(page()));
    expect(ctas).toHaveLength(1);
    for (const token of PRESS) expect(ctas[0]).toContain(token);
  });

  it("presses the SIGN IN ghost link with the CTA's own press", async () => {
    const html = await rendered(page());
    const [cta] = amberCtas(html);
    const [signIn] = signInLinks(html);
    expect(pressOf(cta)).toHaveLength(PRESS.length);
    expect(pressOf(signIn)).toEqual(pressOf(cta));
  });

  it("an unknown token is a 404 and changes nothing", async () => {
    await seed("the-real-token");
    expect(await digestOf(page("no-such-token"))).toContain("404");
    const [row] = await db.select().from(people).where(eq(people.id, "reader"));
    expect(row?.dailySubscribed).toBe(true);
    expect(row?.unsubscribedAt).toBeNull();
  });
});
