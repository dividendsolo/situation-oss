import { authorId, authorNode } from "@/about/author";
import { PLAN_AMOUNT_USD, PLAN_LABEL, PLANS } from "@/polar/plans";
import { LANDING_FAQ } from "./faq";

export const SITUATION_URL = "https://situation.dividendsolo.com";

export const SITE_TITLE =
  "Every situation on one live map, no more tabs · Situation";

export const LANDING_TITLE =
  "Situation: Every Market-Moving Event on One Live Map";

export const SITUATION_DESCRIPTION =
  "A live world map of every situation that moves a market: X, live news, oil and the Treasury, refreshed every minute. Free to open, no card.";

export const SITE_NAME = "Situation";

export const OG_DESCRIPTION =
  "A live world map of every situation that moves a market: X, live streams, oil prices and the Treasury on one screen.";

export const OG_IMAGE_ALT =
  "Every situation on one live map. A world map with Hormuz, Ukraine, the plague and US debt pinned.";

export const SITE_ID = `${SITUATION_URL}/#website`;

export const SITE_ORG_ID = `${SITUATION_URL}/#organization`;

export const LANDING_ID = `${SITUATION_URL}/`;

export function siteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": SITE_ORG_ID,
        name: "Dividend Solo",
        url: SITUATION_URL,
        logo: `${SITUATION_URL}/icon.png`,
        founder: { "@id": authorId(SITUATION_URL) },
      },
      {
        "@type": "WebSite",
        "@id": SITE_ID,
        name: SITE_NAME,
        url: SITUATION_URL,
      },
      authorNode(SITUATION_URL),
    ],
  };
}

export function landingJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Situation",
    applicationCategory: "NewsApplication",
    operatingSystem: "Web",
    description: SITUATION_DESCRIPTION,
    url: SITUATION_URL,
    isPartOf: { "@id": SITE_ID },
    offers: PLANS.map((plan) => ({
      "@type": "Offer",
      name: PLAN_LABEL[plan],
      price: PLAN_AMOUNT_USD[plan].toFixed(2),
      priceCurrency: "USD",
      url: `${SITUATION_URL}/buy?plan=${plan}`,
    })),
  };
}

export function landingFaqJsonLd(now: Date) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": LANDING_ID,
    url: LANDING_ID,
    name: LANDING_TITLE,
    dateModified: now.toISOString(),
    isPartOf: { "@id": SITE_ID },
    mainEntity: LANDING_FAQ.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
