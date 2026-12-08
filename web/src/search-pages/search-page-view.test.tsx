import { renderToStaticMarkup } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import CyberAttackMap, {
  metadata as cyberHead,
} from "@/app/cyber-attack-map/page";
import IranWarMap, { metadata as iranHead } from "@/app/iran-war-map/page";
import PlagueMap, { metadata as plagueHead } from "@/app/plague-map/page";
import SevereWeather, {
  metadata as weatherHead,
} from "@/app/severe-weather/page";
import HormuzMap, {
  metadata as hormuzHead,
} from "@/app/strait-of-hormuz-map/page";
import UkraineWarMap, {
  metadata as ukraineHead,
} from "@/app/ukraine-war-map/page";
import { headlines } from "@/db/schema";
import { forgetGuestCopies } from "@/guest-cache/guest";
import { testDatabase } from "@/test/database";
import {
  CYBER_ATTACK_MAP,
  HORMUZ_MAP,
  IRAN_WAR_MAP,
  PLAGUE_MAP,
  SEARCH_PAGES,
  SEVERE_WEATHER,
  UKRAINE_WAR_MAP,
  WAR_MAPS,
} from "./pages";

vi.mock("@/db/server", () => ({ getDb: () => db }));

let db: Awaited<ReturnType<typeof testDatabase>>;

const AT = new Date("2026-11-08T15:00:00Z");

beforeAll(async () => {
  db = await testDatabase();
});

beforeEach(async () => {
  forgetGuestCopies();
  await db.delete(headlines);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AT);
});

afterEach(() => {
  vi.useRealTimers();
});

const SEARCHES = [
  {
    page: UKRAINE_WAR_MAP,
    render: UkraineWarMap,
    head: ukraineHead,
    queries: ["ukraine war map"],
  },
  {
    page: IRAN_WAR_MAP,
    render: IranWarMap,
    head: iranHead,
    queries: ["iran war map", "iran live map"],
  },
  {
    page: HORMUZ_MAP,
    render: HormuzMap,
    head: hormuzHead,
    queries: ["strait of hormuz map"],
  },
  {
    page: CYBER_ATTACK_MAP,
    render: CyberAttackMap,
    head: cyberHead,
    queries: ["cyber attack map"],
  },
  {
    page: SEVERE_WEATHER,
    render: SevereWeather,
    head: weatherHead,
    queries: ["severe weather"],
  },
  {
    page: PLAGUE_MAP,
    render: PlagueMap,
    head: plagueHead,
    queries: ["plague map", "bubonic plague map"],
  },
];

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .toLowerCase();

const firstWords = (html: string, count: number) => {
  const main = html.slice(html.indexOf("<h1"));
  return text(main).trim().split(" ").slice(0, count).join(" ");
};

const seeded = (
  url: string,
  title: string,
  source: string,
  at = "2026-11-08T12:00:00Z",
) => ({
  url,
  title,
  source,
  postedAt: new Date(at),
  fetchedAt: new Date(at),
});

describe("the search pages", () => {
  it("give every search page a route of its own", () => {
    expect(SEARCHES.map(({ page }) => page.path).sort()).toEqual(
      SEARCH_PAGES.map((page) => page.path).sort(),
    );
  });

  it("put the search in the title, the H1 and the first 100 words", async () => {
    for (const { render, head, queries } of SEARCHES) {
      const html = renderToStaticMarkup(await render());
      const h1 = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? "";
      for (const query of queries) {
        expect(String(head.title).toLowerCase(), query).toContain(query);
        expect(firstWords(html, 100), query).toContain(query);
        expect(text(h1), query).toContain(query);
      }
    }
  });

  it("fit a search result: the description 160 characters or fewer", () => {
    for (const { head, queries } of SEARCHES) {
      expect(String(head.description).length, queries[0]).toBeLessThanOrEqual(
        160,
      );
    }
  });

  it("link to the desk and carry the wire's lines a guest may see", async () => {
    vi.setSystemTime(new Date("2026-11-08T15:10:00Z"));
    await db
      .insert(headlines)
      .values([
        seeded(
          "https://example.com/kharkiv",
          "Russian missile strike hits Kharkiv",
          "@KyivIndependent",
        ),
        seeded(
          "https://example.com/odesa",
          "Drone attack on Odesa port",
          "@KyivIndependent",
          "2026-11-08T15:00:00Z",
        ),
      ]);
    const html = renderToStaticMarkup(await UkraineWarMap());
    expect(html).toContain('href="/desk"');
    expect(html).toContain("Russian missile strike hits Kharkiv");
    expect(html).toContain("Kharkiv</span>");
    expect(html).not.toContain("Odesa");
    expect(ukraineHead.alternates?.canonical).toBe("/ukraine-war-map");
  });

  it("link each wire line to the desk, never to a share URL that redirects", async () => {
    vi.setSystemTime(new Date("2026-11-08T15:10:00Z"));
    const kharkiv = "Russian missile strike hits Kharkiv";
    const isfahan = "Israeli air strike hits Isfahan in Iran";
    const breach =
      "Ransomware attack takes down hospitals in the United States";
    const tornado = "Tornado warning for Palm Beach County until 10 PM";
    const plague = "Pneumonic plague case confirmed in Irkutsk";
    const ids = new Map<string, number>();
    for (const [url, title, source] of [
      ["https://example.com/kharkiv", kharkiv, "@KyivIndependent"],
      ["https://example.com/isfahan", isfahan, "@PressTV"],
      ["https://example.com/breach", breach, "@vxunderground"],
      ["https://example.com/tornado", tornado, "@ryanhallyall"],
      ["https://example.com/plague", plague, "@Rospotrebnadzor"],
    ] as [string, string, string][]) {
      const [row] = await db
        .insert(headlines)
        .values(seeded(url, title, source))
        .returning({ id: headlines.id });
      ids.set(title, row.id);
    }

    const idFor = new Map([
      [UKRAINE_WAR_MAP.path, ids.get(kharkiv)],
      [IRAN_WAR_MAP.path, ids.get(isfahan)],
      [HORMUZ_MAP.path, ids.get(isfahan)],
      [CYBER_ATTACK_MAP.path, ids.get(breach)],
      [SEVERE_WEATHER.path, ids.get(tornado)],
      [PLAGUE_MAP.path, ids.get(plague)],
    ]);

    for (const { render, page } of SEARCHES) {
      const html = renderToStaticMarkup(await render());
      const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(
        (each) => each[1],
      );
      expect(
        hrefs.filter((href) => href.startsWith("/s/")),
        page.path,
      ).toEqual([]);
      expect(hrefs, page.path).toContain(`/desk?h=${idFor.get(page.path)}`);
    }
  });

  it("show the situation's map at the top, before the first list", async () => {
    for (const { page, render } of SEARCHES.filter(({ page }) => page.embed)) {
      const html = renderToStaticMarkup(await render());
      const frame =
        html.match(/<iframe[^>]*src="\/map\/[a-z_]+\/embed"[^>]*>/)?.[0] ?? "";
      expect(frame, page.path).toContain(`src="/map/${page.situation}/embed"`);
      expect(frame, page.path).toContain('loading="lazy"');
      expect(frame, page.path).toMatch(/title="[^"]+"/);
      expect(html.indexOf("<iframe"), page.path).toBeLessThan(
        html.indexOf("<h2"),
      );
      expect(html.indexOf("<iframe"), page.path).toBeGreaterThan(
        html.indexOf("Updated "),
      );
    }
  });

  it("lead with the wire on the page whose situation the map does not draw", async () => {
    const html = renderToStaticMarkup(await SevereWeather());
    expect(html).not.toContain("<iframe");
    expect(html).toContain('href="/desk"');
    expect(html.indexOf("<h2")).toBeGreaterThan(html.indexOf("Updated "));
    expect(text(html)).toContain("the newest on the severe weather wire");
  });

  it("answer the buyer's question on the page and in FAQPage markup", async () => {
    for (const { page, render } of SEARCHES) {
      const html = renderToStaticMarkup(await render());
      const ld = [
        ...html.matchAll(/application\/ld\+json">(.*?)<\/script>/g),
      ].map((match) => JSON.parse(match[1]));
      const faq = ld.find((data) => data["@type"] === "FAQPage");
      expect(faq, page.path).toBeDefined();
      const asked = faq.mainEntity[0];
      expect(asked.name, page.path).toBe(`Is there a live ${page.name}?`);
      expect(asked.acceptedAnswer.text, page.path).toMatch(/^Yes\. /);
      expect(asked.acceptedAnswer.text, page.path).toContain(
        `Situation's ${page.name}`,
      );
      const costs = faq.mainEntity.find(
        (entry: { name: string }) => entry.name === "What does it cost?",
      );
      expect(costs.acceptedAnswer.text, page.path).toContain("$5 a month");
      for (const entry of faq.mainEntity) {
        expect(text(html), page.path).toContain(entry.name.toLowerCase());
        expect(text(html), page.path).toContain(
          entry.acceptedAnswer.text.toLowerCase(),
        );
      }
    }
  });

  it("say in a dated line what changed on the map in the last 24 hours", async () => {
    vi.setSystemTime(new Date("2026-11-08T15:10:00Z"));
    await db
      .insert(headlines)
      .values(
        seeded(
          "https://example.com/kharkiv-today",
          "Russian missile strike hits Kharkiv",
          "@KyivIndependent",
        ),
      );
    const html = text(renderToStaticMarkup(await UkraineWarMap()));
    expect(html).toContain("updated 8 november 2026, 14:10 utc");
    expect(html).toContain(
      "in the last 24 hours the wire reported 1 place hit: kharkiv, at 12:00 utc.",
    );
  });

  it("say in a dated line what the wire itself carried when the map does not draw it", async () => {
    vi.setSystemTime(new Date("2026-11-08T15:10:00Z"));
    await db
      .insert(headlines)
      .values(
        seeded(
          "https://example.com/tornado-today",
          "Tornado warning for Palm Beach County until 10 PM",
          "@ryanhallyall",
        ),
      );
    const html = text(renderToStaticMarkup(await SevereWeather()));
    expect(html).toContain("updated 8 november 2026, 14:10 utc");
    expect(html).toContain(
      "in the last 24 hours the severe weather wire carried 1 line; the newest is 8 november 2026, at 12:00 utc.",
    );
  });

  it("link the other live pages from the body, not only the footer", async () => {
    for (const { page, render } of SEARCHES) {
      const html = renderToStaticMarkup(await render());
      const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
      for (const other of SEARCH_PAGES.filter((one) => one !== page)) {
        expect(main, page.path).toContain(`href="${other.path}"`);
      }
      expect(main, page.path).not.toContain(`href="${page.path}"`);
    }
  });

  it("link the debt clock, whose page is the debt situation's own", async () => {
    for (const { page, render } of SEARCHES) {
      const html = renderToStaticMarkup(await render());
      expect(html, page.path).toContain('href="/clock"');
    }
  });

  it("keep the war maps in the SitePage footer, where the design pins them", async () => {
    const html = renderToStaticMarkup(await HormuzMap());
    const footer = html.slice(html.indexOf('aria-label="Footer"'));
    for (const page of WAR_MAPS) {
      expect(footer).toContain(`href="${page.path}"`);
    }
    for (const page of SEARCH_PAGES.filter((one) => !WAR_MAPS.includes(one))) {
      expect(footer).not.toContain(`href="${page.path}"`);
    }
  });
});
