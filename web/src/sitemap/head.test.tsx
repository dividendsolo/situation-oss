import type { Metadata } from "next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { accessFor } from "@/access/access";
import About, { metadata as aboutHead } from "@/app/about/page";
import Changelog, { metadata as changelogHead } from "@/app/changelog/page";
import Clock, { metadata as clockHead } from "@/app/clock/page";
import CyberAttackMap, {
  metadata as cyberHead,
} from "@/app/cyber-attack-map/page";
import Data, { metadata as dataHead } from "@/app/data/page";
import Desk, { metadata as deskHead } from "@/app/desk/page";
import IranWarMap, { metadata as iranHead } from "@/app/iran-war-map/page";
import { metadata as layoutHead } from "@/app/layout";
import OneMap, { metadata as mapHead } from "@/app/map/page";
import McpServer, { metadata as mcpHead } from "@/app/mcp-server/page";
import Landing, { metadata as landingHead } from "@/app/page";
import PlagueMap, { metadata as plagueHead } from "@/app/plague-map/page";
import Privacy, { metadata as privacyHead } from "@/app/privacy/page";
import SevereWeather, {
  metadata as weatherHead,
} from "@/app/severe-weather/page";
import { SiteHead, siteOrigin } from "@/app/site-head";
import SituationDaily, {
  metadata as dailyHead,
} from "@/app/situation-daily/page";
import HormuzMap, {
  metadata as hormuzHead,
} from "@/app/strait-of-hormuz-map/page";
import Terms, { metadata as termsHead } from "@/app/terms/page";
import UkraineWarMap, {
  metadata as ukraineHead,
} from "@/app/ukraine-war-map/page";
import GodsViewAi, {
  metadata as godsviewHead,
} from "@/app/vs/godsview-ai/page";
import type { Visitor } from "@/desk/visitor";
import { SITE_ID } from "@/landing/seo";
import { testDatabase } from "@/test/database";
import { sitemapUrls } from "./sitemap";

const jar = new Map<string, string>();

vi.mock("next/navigation", () => ({ usePathname: () => null }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "localhost:3472" }),
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    has: (name: string) => jar.has(name),
  }),
}));

vi.mock("@/db/server", () => ({ getDb: () => db }));

vi.mock("@/desk/visitor", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desk/visitor")>()),
  currentVisitor: async () => visitor,
  readVisitor: async () => ({ visitor, renewed: [] }),
}));

let db: Awaited<ReturnType<typeof testDatabase>>;

const visitor: Visitor = {
  person: null,
  access: accessFor(null, new Date("2026-10-28T09:00:00Z")),
  tester: false,
  viewAs: null,
};

const servedDescription = (page: Metadata) =>
  String(page.description ?? layoutHead.description);

const servedTitle = (page: Metadata) =>
  typeof page.title === "string" ? page.title : "";

const document = (body: ReactNode) =>
  renderToStaticMarkup(
    <>
      <SiteHead />
      {body}
    </>,
  );

type Page = {
  path: string;
  head: Metadata;
  title: string;
  description: string;
  render: () => Promise<string>;
  structuredData: string[];
};

const pages: Page[] = [
  {
    path: "/",
    head: landingHead,
    title: servedTitle(landingHead),
    description: servedDescription(landingHead),
    structuredData: [
      "Organization",
      "WebSite",
      "Person",
      "SoftwareApplication",
      "FAQPage",
    ],
    render: async () =>
      document(await Landing({ searchParams: Promise.resolve({}) })),
  },
  {
    path: "/desk",
    head: deskHead,
    title: servedTitle(deskHead),
    description: servedDescription(deskHead),
    structuredData: ["Organization", "WebSite", "Person", "WebPage"],
    render: async () =>
      document(await Desk({ searchParams: Promise.resolve({}) })),
  },
  {
    path: "/changelog",
    head: changelogHead,
    title: servedTitle(changelogHead),
    description: servedDescription(changelogHead),
    structuredData: ["Organization", "WebSite", "Person", "CollectionPage"],
    render: async () => document(await Changelog()),
  },
  {
    path: "/about",
    head: aboutHead,
    title: servedTitle(aboutHead),
    description: servedDescription(aboutHead),
    structuredData: ["Organization", "WebSite", "Person", "AboutPage"],
    render: async () => document(About()),
  },
  {
    path: "/clock",
    head: clockHead,
    title: servedTitle(clockHead),
    description: servedDescription(clockHead),
    structuredData: ["Organization", "WebSite", "Person"],
    render: async () => document(await Clock()),
  },
  {
    path: "/data",
    head: dataHead,
    title: servedTitle(dataHead),
    description: servedDescription(dataHead),
    structuredData: ["Organization", "WebSite", "Person", "Dataset"],
    render: async () => document(await Data()),
  },
  {
    path: "/map",
    head: mapHead,
    title: servedTitle(mapHead),
    description: servedDescription(mapHead),
    structuredData: ["Organization", "WebSite", "Person", "WebPage"],
    render: async () =>
      document(await OneMap({ searchParams: Promise.resolve({}) })),
  },
  {
    path: "/privacy",
    head: privacyHead,
    title: servedTitle(privacyHead),
    description: servedDescription(privacyHead),
    structuredData: ["Organization", "WebSite", "Person"],
    render: async () => document(Privacy()),
  },
  {
    path: "/mcp-server",
    head: mcpHead,
    title: servedTitle(mcpHead),
    description: servedDescription(mcpHead),
    structuredData: ["Organization", "WebSite", "Person", "WebPage"],
    render: async () => document(McpServer()),
  },
  {
    path: "/terms",
    head: termsHead,
    title: servedTitle(termsHead),
    description: servedDescription(termsHead),
    structuredData: ["Organization", "WebSite", "Person"],
    render: async () => document(Terms()),
  },
  ...[
    { path: "/ukraine-war-map", head: ukraineHead, page: UkraineWarMap },
    { path: "/iran-war-map", head: iranHead, page: IranWarMap },
    { path: "/strait-of-hormuz-map", head: hormuzHead, page: HormuzMap },
    { path: "/cyber-attack-map", head: cyberHead, page: CyberAttackMap },
    { path: "/severe-weather", head: weatherHead, page: SevereWeather },
    { path: "/plague-map", head: plagueHead, page: PlagueMap },
    {
      path: "/vs/godsview-ai",
      head: godsviewHead,
      page: GodsViewAi,
      faq: false,
    },
    {
      path: "/situation-daily",
      head: dailyHead,
      page: SituationDaily,
    },
  ].map(({ path, head, page, faq = true }) => ({
    path,
    head,
    title: servedTitle(head),
    description: servedDescription(head),
    structuredData: [
      "Organization",
      "WebSite",
      "Person",
      "WebPage",
      ...(faq ? ["FAQPage"] : []),
    ],
    render: async () => document(await page()),
  })),
];

const html: Record<string, string> = {};

type Node = { "@type": string; isPartOf?: { "@id": string } };

const jsonLdNodes = (page: string): Node[] =>
  [
    ...html[page].matchAll(
      /<script type="application\/ld\+json">(.*?)<\/script>/g,
    ),
  ].flatMap((match) => {
    const data = JSON.parse(match[1]);
    return data["@graph"] ?? [data];
  });

const jsonLdTypes = (page: string) =>
  jsonLdNodes(page).map((node) => node["@type"]);

beforeAll(async () => {
  db = await testDatabase();
  for (const page of pages) html[page.path] = await page.render();
});

describe("the head of every page in the sitemap", () => {
  it("covers every URL the sitemap lists, and no others", () => {
    expect(pages.map((page) => page.path).sort()).toEqual(
      sitemapUrls(siteOrigin())
        .map((url) => new URL(url.loc).pathname)
        .sort(),
    );
  });

  it("leaves every page in it open to a crawler: not one carries a noindex", () => {
    for (const page of pages) {
      expect(page.head.robots ?? {}, page.path).not.toMatchObject({
        index: false,
      });
    }
  });

  it("gives every page its own canonical and og:url", () => {
    for (const page of pages) {
      expect(page.head.alternates?.canonical, page.path).toBe(page.path);
      expect(page.head.openGraph?.url, page.path).toBe(page.path);
    }
  });

  it("keeps the share tags in the metadata only, so no page renders a second copy", () => {
    for (const page of pages) {
      expect(html[page.path], page.path).not.toContain('property="og:');
      expect(html[page.path], page.path).not.toContain('<link rel="canonical"');
      expect(html[page.path], page.path).not.toContain('name="twitter:');
    }
  });

  it("gives every page a description no other page serves", () => {
    for (const page of pages) {
      expect(page.description, page.path).not.toBe("");
      expect(page.description, page.path).not.toBe("undefined");
    }
    expect(new Set(pages.map((page) => page.description)).size).toBe(
      pages.length,
    );
  });

  it("gives every page its own share title: the page's own tab title, and no other page's", () => {
    for (const page of pages) {
      expect(page.head.openGraph?.title, page.path).toBe(page.title);
      expect(page.title, page.path).not.toBe("");
      expect(page.title, page.path).not.toBe("SITUATION");
    }
    expect(new Set(pages.map((page) => page.head.openGraph?.title)).size).toBe(
      pages.length,
    );
    expect(
      new Set(pages.map((page) => page.head.openGraph?.title)).has("SITUATION"),
    ).toBe(false);
  });

  it("describes the site, and the page, in structured data", () => {
    for (const page of pages) {
      expect(jsonLdTypes(page.path), page.path).toEqual(page.structuredData);
    }
  });

  it("puts the desk, the map and the changelog under the site, not under the front page", () => {
    for (const path of ["/desk", "/map", "/changelog"]) {
      expect(jsonLdNodes(path).at(-1)?.isPartOf, path).toEqual({
        "@id": SITE_ID,
      });
    }
  });
});
