import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ABOUT_HEADING } from "@/about/author";
import { Breadcrumbs, breadcrumbJsonLd, PAGE_CRUMBS } from "@/app/breadcrumbs";
import { MAP_NAME } from "@/app/map/copy";
import { SiteHead } from "@/app/site-head";
import { CLOCK_HEADING } from "@/clock/seo";
import { SITE_NAME } from "@/landing/seo";
import { DATA_HEADING } from "@/public-data/seo";
import { sitemapUrls } from "@/sitemap/sitemap";

let pathname: string | null = "/";

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const HOST = "https://situation.dividendsolo.com";

const PUBLIC_PATHS = sitemapUrls(HOST).map(({ loc }) => new URL(loc).pathname);

type ListItem = {
  "@type": string;
  position: number;
  name: string;
  item: string;
};

type BreadcrumbList = {
  "@context": string;
  "@type": string;
  itemListElement: ListItem[];
};

const blockIn = (html: string): BreadcrumbList | null => {
  const json = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
  )?.[1];
  return json ? (JSON.parse(json) as BreadcrumbList) : null;
};

const rendered = (path: string | null) => {
  pathname = path;
  return renderToStaticMarkup(<Breadcrumbs site={HOST} />);
};

describe("the breadcrumb list", () => {
  it("names every public page the sitemap lists, except the front page", () => {
    for (const path of PUBLIC_PATHS) {
      if (path === "/") continue;
      const list = blockIn(rendered(path));
      expect(list?.["@type"], path).toBe("BreadcrumbList");
      expect(list?.itemListElement.at(-1)?.item, path).toBe(`${HOST}${path}`);
    }
  });

  it("is the site, then the page, each a numbered item", () => {
    expect(blockIn(rendered("/map"))).toEqual({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${HOST}/` },
        {
          "@type": "ListItem",
          position: 2,
          name: MAP_NAME,
          item: `${HOST}/map`,
        },
      ],
    });
  });

  it("marks up no path that is not a public page", () => {
    for (const path of [
      "/",
      "/s/12",
      "/session/new",
      "/passwords/new",
      "/join/unsubscribe/token",
      "/bought/thanks",
      "/clock/embed",
      "/map/hormuz",
      "/map/hormuz/embed",
      "/data/strait-of-hormuz",
      "/nope",
      "/__proto__",
      "/constructor",
      "/toString",
    ]) {
      expect(rendered(path), path).toBe("");
    }
  });

  it("keeps the crumb table to exactly the public pages", () => {
    expect(Object.keys(PAGE_CRUMBS).sort()).toEqual(
      PUBLIC_PATHS.filter((path) => path !== "/").sort(),
    );
  });

  it("names a page with the page's own words", () => {
    expect(PAGE_CRUMBS["/clock"]).toBe(CLOCK_HEADING);
    expect(PAGE_CRUMBS["/data"]).toBe(DATA_HEADING);
    expect(PAGE_CRUMBS["/map"]).toBe(MAP_NAME);
    expect(PAGE_CRUMBS["/about"]).toBe(ABOUT_HEADING);
  });

  it("writes nothing for a path it has no crumb for", () => {
    expect(breadcrumbJsonLd(HOST, "/nope")).toBeNull();
  });
});

describe("the site head", () => {
  it("carries the page's breadcrumb beside the site's own graph", () => {
    pathname = "/changelog";
    const html = renderToStaticMarkup(<SiteHead site={HOST} />);
    const blocks = [
      ...html.matchAll(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
      ),
    ].map((match) => JSON.parse(match[1])) as {
      "@type"?: string;
      "@graph"?: { "@type": string }[];
      itemListElement?: ListItem[];
    }[];

    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.["@graph"]?.map((node) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
      "Person",
    ]);
    expect(blocks[1]?.["@type"]).toBe("BreadcrumbList");
    expect(blocks[1]?.itemListElement?.at(-1)?.item).toBe(`${HOST}/changelog`);
  });
});
