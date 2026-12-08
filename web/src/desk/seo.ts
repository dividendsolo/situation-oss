import { SITE_ID } from "@/landing/seo";

export const LOCKED_ROWS_SELECTOR = ".desk-locked";

export const DESK_TITLE = "The desk: the wire, the map and the numbers";

export const DESK_CRUMB = "The desk";

export const DESK_PAGE_TITLE = `${DESK_TITLE} · Situation`;

export function deskJsonLd(url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": url,
    url,
    name: DESK_TITLE,
    isPartOf: { "@id": SITE_ID },
    isAccessibleForFree: false,
    hasPart: {
      "@type": "WebPageElement",
      isAccessibleForFree: false,
      cssSelector: LOCKED_ROWS_SELECTOR,
    },
  };
}
