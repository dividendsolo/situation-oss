import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "@/auth/auth";
import type { AnyDatabase } from "@/db/database";
import { people } from "@/db/schema";
import type { Mail } from "@/mail/mailer";
import type { Checkout, Polar } from "@/polar/polar";
import { testDatabase } from "@/test/database";

const baseURL = "http://localhost:3471";
const secret = "test-secret-that-is-long-enough-for-better-auth";
const sent: Mail[] = [];
let db: AnyDatabase;
let auth: ReturnType<typeof createAuth>;
let checkout: Checkout;

const polar = {
  createCheckout: async () => ({
    id: checkout.id,
    url: `https://sandbox.polar.sh/checkout/${checkout.id}`,
  }),
  checkout: async (id: string) => ({ ...checkout, id }),
  disputes: async () => [],
} as Polar;

vi.mock("@/auth/server", () => ({ getAuth: () => auth }));
vi.mock("@/db/server", () => ({ getDb: () => db }));
vi.mock("@/polar/server", () => ({
  getPolar: () => polar,
  polarEnv: () => ({ POLAR_ACCESS_TOKEN: "t", POLAR_PRODUCT_ID: "p" }),
  siteUrl: () => baseURL,
}));

const { GET: buy } = await import("@/app/buy/route");
const { GET: bought } = await import("@/app/bought/route");

beforeAll(async () => {
  db = await testDatabase();
  auth = createAuth({
    db,
    sendMail: async (mail) => {
      sent.push(mail);
    },
    baseURL,
    secret,
  });
});

beforeEach(() => {
  sent.length = 0;
});

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

const paid = (id: string, email: string, createdAt: string): Checkout =>
  ({
    id,
    status: "succeeded",
    customer_email: email,
    order_id: `order-${id}`,
    product_id: "p",
    created_at: createdAt,
  }) as Checkout;

class Browser {
  jar = new Map<string, string>();

  async get(handler: (request: Request) => Promise<Response>, path: string) {
    const headers = new Headers({
      "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
      "sec-fetch-site": "same-origin",
    });
    if (this.jar.size)
      headers.set(
        "cookie",
        [...this.jar].map(([name, value]) => `${name}=${value}`).join("; "),
      );
    const response = await handler(new Request(baseURL + path, { headers }));
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      const expired = attributes.some((a) => /^\s*max-age=0\s*$/i.test(a));
      if (expired || value === "") this.jar.delete(name);
      else this.jar.set(name, value);
    }
    return response;
  }

  async signedInAs() {
    const cookie = [...this.jar]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
    const session = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    return session?.user.email ?? null;
  }
}

const lifetime = async (email: string) =>
  (await db.select().from(people).where(eq(people.email, email)))[0]?.access ===
  "lifetime";

const expectMagicLinkNotSession = async (
  browser: Browser,
  id: string,
  email: string,
) => {
  const response = await browser.get(bought, `/bought?checkout_id=${id}`);
  expect(await browser.signedInAs()).toBeNull();
  expect(response.headers.get("location")).toBe(
    `${baseURL}/bought/thanks?check=email`,
  );
  expect(await lifetime(email)).toBe(true);
  expect(sent.map((mail) => [mail.to, mail.subject])).toEqual([
    [email, "Your SITUATION magic link"],
  ]);
};

describe("back from Polar at /bought", () => {
  it("paying with someone else's email signs the payer in as nobody and mails that person", async () => {
    await db.insert(people).values({
      id: "victim",
      email: "victim@example.test",
      unsubscribeToken: "victim-token",
      access: "free_week",
      confirmedAt: new Date(),
    });
    checkout = paid("c-typed", "victim@example.test", minutesAgo(5));
    const payer = new Browser();
    await payer.get(buy, "/buy");
    await expectMagicLinkNotSession(payer, "c-typed", "victim@example.test");
  });

  it("the browser that started the checkout gets access for the buyer, a magic link, and no session", async () => {
    checkout = paid("c-mine", "paid@example.com", minutesAgo(10));
    const browser = new Browser();
    const started = await browser.get(buy, "/buy");
    expect(started.headers.get("location")).toBe(
      "https://sandbox.polar.sh/checkout/c-mine",
    );
    await expectMagicLinkNotSession(browser, "c-mine", "paid@example.com");
  });

  it("a browser that never started the checkout gets access for the buyer, a magic link, and no session", async () => {
    checkout = paid("c-other", "other@example.com", minutesAgo(5));
    await expectMagicLinkNotSession(
      new Browser(),
      "c-other",
      "other@example.com",
    );
  });

  it("replaying the return URL sends one magic link for the checkout", async () => {
    checkout = paid("c-replayed", "replayed@example.com", minutesAgo(5));
    await expectMagicLinkNotSession(
      new Browser(),
      "c-replayed",
      "replayed@example.com",
    );
    const response = await new Browser().get(
      bought,
      "/bought?checkout_id=c-replayed",
    );
    expect(response.headers.get("location")).toBe(
      `${baseURL}/bought/thanks?check=email`,
    );
    expect(await new Browser().signedInAs()).toBeNull();
    expect(sent.map((mail) => mail.to)).toEqual(["replayed@example.com"]);
  });

  it("the buyer's own signed-in browser gets no extra magic link", async () => {
    checkout = paid("c-again", "again@example.com", minutesAgo(10));
    const browser = new Browser();
    await browser.get(buy, "/buy");
    await browser.get(bought, "/bought?checkout_id=c-again");
    const link = sent[0]?.text.match(/https?:\/\/\S+/)?.[0] ?? "";
    await browser.get(auth.handler, link.slice(baseURL.length));
    expect(await browser.signedInAs()).toBe("again@example.com");
    sent.length = 0;
    const again = await browser.get(bought, "/bought?checkout_id=c-again");
    expect(again.headers.get("location")).toBe(`${baseURL}/bought/thanks`);
    expect(await browser.signedInAs()).toBe("again@example.com");
    expect(sent).toEqual([]);
  });

  it("a confirmed checkout, Pay clicked but the payment not final, grants nothing", async () => {
    checkout = {
      ...paid("c-confirmed", "confirmed@example.com", minutesAgo(1)),
      status: "confirmed",
    };
    const browser = new Browser();
    await browser.get(buy, "/buy");
    const response = await browser.get(
      bought,
      "/bought?checkout_id=c-confirmed",
    );
    expect(response.headers.get("location")).toBe(`${baseURL}/bought/thanks`);
    expect(await browser.signedInAs()).toBeNull();
    expect(await lifetime("confirmed@example.com")).toBe(false);
    expect(sent).toEqual([]);
  });

  it("an unpaid checkout signs nothing in and sends nothing", async () => {
    checkout = {
      ...paid("c-open", "open@example.com", minutesAgo(1)),
      status: "open",
    };
    const browser = new Browser();
    await browser.get(buy, "/buy");
    const response = await browser.get(bought, "/bought?checkout_id=c-open");
    expect(response.headers.get("location")).toBe(`${baseURL}/bought/thanks`);
    expect(await browser.signedInAs()).toBeNull();
    expect(sent).toEqual([]);
  });
});
