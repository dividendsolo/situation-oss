import { describe, expect, it } from "vitest";
import { SITE_ID } from "@/landing/seo";
import { DESK_TITLE, deskJsonLd, LOCKED_ROWS_SELECTOR } from "./seo";

describe("the desk's own structured data", () => {
  it("marks the locked rows as paywalled content", () => {
    const page = deskJsonLd("https://situation.dividendsolo.com/desk");
    expect(page["@type"]).toBe("WebPage");
    expect(page["@id"]).toBe("https://situation.dividendsolo.com/desk");
    expect(page.url).toBe("https://situation.dividendsolo.com/desk");
    expect(page.name).toBe(DESK_TITLE);
    expect(page.isPartOf).toEqual({ "@id": SITE_ID });
    expect(page.isAccessibleForFree).toBe(false);
  });

  it("points the paywalled part at the locked rows", () => {
    expect(LOCKED_ROWS_SELECTOR).toBe(".desk-locked");
    expect(
      deskJsonLd("https://situation.dividendsolo.com/desk").hasPart,
    ).toEqual({
      "@type": "WebPageElement",
      isAccessibleForFree: false,
      cssSelector: ".desk-locked",
    });
  });
});
