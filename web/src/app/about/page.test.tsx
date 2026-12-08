import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ABOUT_DESCRIPTION,
  ABOUT_HEADING,
  ABOUT_TITLE,
  AUTHOR_NAME,
  AUTHOR_PATH,
  FOUNDER_SENTENCE,
} from "@/about/author";
import { loadContactEmail } from "@/config/situations";
import { SITUATION_DESCRIPTION } from "@/landing/seo";
import About, { metadata } from "./page";

const ORIGIN = "https://situation.dividendsolo.com";

const html = renderToStaticMarkup(About());

const jsonLd = () => {
  const script = html.match(
    /<script type="application\/ld\+json">(.*?)<\/script>/,
  )?.[1];
  return JSON.parse(script ?? "{}");
};

describe("the about page", () => {
  it("says who writes Situation, signed with the byline that links back here", () => {
    expect(html).toMatch(new RegExp(`<h1[^>]*>${ABOUT_HEADING}</h1>`));
    expect(html).toContain(FOUNDER_SENTENCE);
    expect(html).toContain(SITUATION_DESCRIPTION);
    expect(html).toMatch(
      new RegExp(`<a[^>]*href="${AUTHOR_PATH}"[^>]*>${AUTHOR_NAME}</a>`),
    );
  });

  it("sends questions to the contact address and points at the changelog", () => {
    expect(html).toContain(`href="mailto:${loadContactEmail()}"`);
    expect(html).toContain('href="/changelog"');
    expect(html).toContain('href="/desk"');
  });

  it("names itself to a search engine as the person's page", () => {
    expect(metadata.title).toBe(ABOUT_TITLE);
    expect(metadata.description).toBe(ABOUT_DESCRIPTION);
    expect(metadata.alternates?.canonical).toBe("/about");
    expect(metadata.openGraph?.title).toBe(ABOUT_TITLE);
    const page = jsonLd();
    expect(page["@type"]).toBe("AboutPage");
    expect(page.url).toBe(`${ORIGIN}/about`);
    expect(page.mainEntity).toMatchObject({
      "@type": "Person",
      "@id": `${ORIGIN}/about`,
      name: AUTHOR_NAME,
      url: `${ORIGIN}/about`,
    });
  });
});
