import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import { headlines } from "@/db/schema";
import type { Visitor } from "@/desk/visitor";
import { shareToken } from "@/share/lock";
import { testDatabase } from "@/test/database";
import SharePage, { generateMetadata } from "./page";

const SECRET = "share-page-test-secret";
const NOT_FOUND = "NEXT_NOT_FOUND";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

let userAgent = "Twitterbot/1.0";
let visitor: Visitor;
let db: Awaited<ReturnType<typeof testDatabase>>;

const afterWork: (() => void)[] = [];

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ "user-agent": userAgent, host: "situation.test" }),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Object.assign(new Error(NOT_FOUND), { digest: NOT_FOUND });
  },
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), {
      digest: `NEXT_REDIRECT;replace;${url};307;`,
    });
  },
}));

vi.mock("next/server", () => ({
  after: (work: () => void) => {
    afterWork.push(work);
  },
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  currentVisitor: async () => visitor,
}));

const at = (minutes: number) => new Date(Date.now() + minutes * 60 * 1000);

const line = (url: string, title: string, minutes: number) => ({
  url,
  title,
  source: "@PressTV",
  postedAt: at(minutes),
  fetchedAt: at(minutes),
});

const FRESH = "https://example.com/fresh";
const NEIGHBOUR = "https://example.com/neighbour";
const OLD = "https://example.com/old";
const FRESH_TITLE = "Explosions reported in the southern Strait of Hormuz";
const OLD_TITLE = "Iran closes the Strait of Hormuz to tankers";

const ids: Record<string, string> = {};

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = SECRET;
  db = await testDatabase();
  const rows = await db
    .insert(headlines)
    .values([
      line(FRESH, FRESH_TITLE, -5),
      line(NEIGHBOUR, "Tanker boarded near Bandar Abbas", -4),
      line(OLD, OLD_TITLE, -180),
    ])
    .returning({ id: headlines.id, url: headlines.url });
  for (const row of rows) ids[row.url] = String(row.id);
});

beforeEach(() => {
  afterWork.length = 0;
  userAgent = "Twitterbot/1.0";
  visitor = {
    person: null,
    access: accessFor(null, new Date()),
    tester: false,
    viewAs: null,
  };
});

const fresh = () => ids[FRESH] ?? "0";
const old = () => ids[OLD] ?? "0";

const rendered = async (id: string, search = "") => {
  const searchParams = Object.fromEntries(new URLSearchParams(search));
  return renderToStaticMarkup(
    await SharePage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
};

const withToken = (id: string) => rendered(id, `?t=${shareToken(id)}`);

describe("a line inside the guest hour", () => {
  it("is a 404 for a link previewer that carries no token", async () => {
    await expect(rendered(fresh())).rejects.toThrow(NOT_FOUND);
  });

  it("is a 404 for an empty user agent", async () => {
    userAgent = "";
    await expect(rendered(fresh())).rejects.toThrow(NOT_FOUND);
  });

  it("is a 404 for a browser", async () => {
    userAgent = CHROME;
    await expect(rendered(fresh())).rejects.toThrow(NOT_FOUND);
  });

  it("is a 404 for a token that is not the line's", async () => {
    for (const search of ["?t=nope", "?t=", `?t=${shareToken("99")}`]) {
      await expect(rendered(fresh(), search)).rejects.toThrow(NOT_FOUND);
    }
  });

  it("is a 404 for a token minted for its neighbour", async () => {
    await expect(
      rendered(fresh(), `?t=${shareToken(ids[NEIGHBOUR] ?? "0")}`),
    ).rejects.toThrow(NOT_FOUND);
  });

  it("renders the full headline for a previewer that carries the token", async () => {
    const html = await withToken(fresh());
    expect(html).toContain("SHARED LINE");
    expect(html).toContain(FRESH_TITLE);
  });

  it("opens for a reader whose own clock is live, token or no token", async () => {
    visitor = {
      person: {
        id: "person-live",
        email: "live@example.com",
        access: "lifetime",
        freeWeekEndsAt: null,
        subscriptionEndsAt: null,
        confirmedAt: null,
        dailySubscribed: true,
        unsubscribeToken: "token",
        hasPassword: true,
      },
      access: accessFor(
        { access: "lifetime", freeWeekEndsAt: null },
        new Date(),
      ),
      tester: false,
      viewAs: null,
    };
    expect(await rendered(fresh())).toContain(FRESH_TITLE);
  });
});

describe("a line the guest clock shows", () => {
  it("renders for a previewer with no token", async () => {
    expect(await rendered(old())).toContain(OLD_TITLE);
  });

  it("sends a browser and a nameless client to the desk", async () => {
    for (const ua of [CHROME, "", "   "]) {
      userAgent = ua;
      await expect(rendered(old())).rejects.toThrow("NEXT_REDIRECT");
    }
  });

  it("records the visit in the same request the redirect answers", async () => {
    userAgent = CHROME;
    await expect(rendered(old())).rejects.toThrow("NEXT_REDIRECT");
    expect(afterWork).toHaveLength(1);
  });
});

describe("what a crawler that reaches the share page is told", () => {
  const meta = (id: string) =>
    generateMetadata({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({}),
    });

  it("asks it not to index the page and to follow its links, for a shared line and for a locked one", async () => {
    for (const id of [old(), fresh(), "999999999"]) {
      expect(await meta(id)).toMatchObject({
        robots: { index: false, follow: true },
      });
    }
  });

  it("still gives the open line its own title and description", async () => {
    expect(await meta(old())).toMatchObject({
      title: { absolute: `${OLD_TITLE} · Situation` },
      description: OLD_TITLE,
    });
  });
});

describe("the card's own image", () => {
  it("carries the token the page was opened with, in og and twitter", async () => {
    const id = fresh();
    const token = shareToken(id);
    const html = await withToken(id);
    expect(html).toContain(
      `content="http://situation.test/s/${id}/card.png?t=${token}"`,
    );
    expect(html).toContain(
      `<meta name="twitter:image" content="http://situation.test/s/${id}/card.png?t=${token}"/>`,
    );
  });

  it("carries no token on a line the guest clock shows", async () => {
    const html = await rendered(old());
    expect(html).toContain(
      `content="http://situation.test/s/${old()}/card.png"`,
    );
  });
});
