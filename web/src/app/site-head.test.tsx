import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LANDING_FAQ } from "@/landing/faq";
import {
  LANDING_TITLE,
  landingFaqJsonLd,
  landingJsonLd,
  SITUATION_DESCRIPTION,
  SITUATION_URL,
  siteJsonLd,
} from "@/landing/seo";
import { PLAN_LABEL, PLAN_PRICE, PLANS } from "@/polar/plans";
import { isShareCard } from "./share-card-gate";
import { DEFAULT_SITE, JsonLd, SiteHead, siteOrigin } from "./site-head";

vi.mock("next/navigation", () => ({ usePathname: () => null }));

describe("siteJsonLd", () => {
  it("carries the site's Organization, WebSite and founder graph, and no application", () => {
    const graph = siteJsonLd()["@graph"];
    expect(graph.map((node) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
      "Person",
    ]);
    expect(graph[0].url).toBe(SITUATION_URL);
    expect(graph[1]["@id"]).toBe(`${SITUATION_URL}/#website`);
    expect(graph[0]).toMatchObject({
      founder: { "@id": `${SITUATION_URL}/about` },
    });
    expect(graph[2]).toMatchObject({
      "@id": `${SITUATION_URL}/about`,
      name: "James",
      url: `${SITUATION_URL}/about`,
    });
  });
});

describe("landingJsonLd", () => {
  it("describes the front page's own application, part of the site", () => {
    expect(landingJsonLd()).toMatchObject({
      "@type": "SoftwareApplication",
      description: SITUATION_DESCRIPTION,
      url: SITUATION_URL,
      isPartOf: { "@id": `${SITUATION_URL}/#website` },
    });
  });

  it("offers every plan at the price the site quotes, at the plan's own checkout", () => {
    const { offers } = landingJsonLd();
    expect(offers).toHaveLength(PLANS.length);
    for (const plan of PLANS) {
      const amount = PLAN_PRICE[plan].replace(/[^\d.]+/g, "");
      expect(offers).toContainEqual({
        "@type": "Offer",
        name: PLAN_LABEL[plan],
        price: Number(amount).toFixed(2),
        priceCurrency: "USD",
        url: `${SITUATION_URL}/buy?plan=${plan}`,
      });
    }
  });
});

describe("landingFaqJsonLd", () => {
  const now = new Date("2026-10-12T14:05:00Z");

  it("is the front page's FAQ, dated when the page was read", () => {
    const faq = landingFaqJsonLd(now);
    expect(faq["@type"]).toBe("FAQPage");
    expect(faq["@id"]).toBe(`${SITUATION_URL}/`);
    expect(faq.url).toBe(`${SITUATION_URL}/`);
    expect(faq.name).toBe(LANDING_TITLE);
    expect(faq.dateModified).toBe("2026-10-12T14:05:00.000Z");
    expect(faq.isPartOf).toEqual({ "@id": `${SITUATION_URL}/#website` });
    expect(faq.mainEntity).toHaveLength(LANDING_FAQ.length);
    expect(faq.mainEntity[0]).toEqual({
      "@type": "Question",
      name: LANDING_FAQ[0].question,
      acceptedAnswer: { "@type": "Answer", text: LANDING_FAQ[0].answer },
    });
  });
});

describe("SiteHead", () => {
  const html = renderToStaticMarkup(
    <SiteHead site="https://situation.dividendsolo.com" />,
  );

  it("puts the site graph in the head, and no share tag of its own", () => {
    expect(html).not.toContain("og:");
    expect(html).not.toContain("twitter:");
    const json = html.match(
      /<script type="application\/ld\+json">(.*?)<\/script>/,
    )?.[1];
    const graph = JSON.parse(json ?? "{}")["@graph"];
    expect(graph.map((node: { "@type": string }) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
      "Person",
    ]);
  });
});

describe("JsonLd", () => {
  it("renders a page's own block", () => {
    expect(renderToStaticMarkup(<JsonLd data={{ "@type": "WebPage" }} />)).toBe(
      '<script type="application/ld+json">{"@type":"WebPage"}</script>',
    );
  });
});

describe("siteOrigin", () => {
  it("is the BETTER_AUTH_URL origin", () => {
    expect(siteOrigin({ BETTER_AUTH_URL: "http://localhost:3478/x" })).toBe(
      "http://localhost:3478",
    );
  });

  it("falls back to production", () => {
    expect(siteOrigin({})).toBe(DEFAULT_SITE);
    expect(siteOrigin({ BETTER_AUTH_URL: "not a url" })).toBe(DEFAULT_SITE);
  });
});

describe("isShareCard", () => {
  it("is only the share card path", () => {
    expect(isShareCard("/s/12")).toBe(true);
    expect(isShareCard("/")).toBe(false);
    expect(isShareCard("/session/new")).toBe(false);
    expect(isShareCard(null)).toBe(false);
  });
});
