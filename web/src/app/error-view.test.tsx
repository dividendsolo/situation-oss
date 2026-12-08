import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { errorDocument } from "@/http/error-document";
import {
  BAD_REQUEST_TITLE,
  BadRequestView,
  NO_SIGNAL_TITLE,
  NoSignalView,
  OUR_FAULT_TITLE,
  OurFaultView,
  STALE_FORM_TITLE,
  StaleFormView,
  UNSUPPORTED_BROWSER_TITLE,
  UnsupportedBrowserView,
} from "./error-pieces";
import { metadata as notFoundMetadata } from "./not-found";

const entities: Record<string, string> = {
  "&mdash;": "—",
  "&ndash;": "–",
  "&amp;": "&",
  "&quot;": '"',
  "&#x27;": "'",
  "&middot;": "·",
  "&hellip;": "…",
};

function visibleText(html: string) {
  return html
    .replace(/<title[\s\S]*?<\/title>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/g, (entity) => entities[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim();
}

type PageName = "400" | "404" | "406" | "422" | "500";

function railsPage(name: PageName) {
  return readFileSync(
    fileURLToPath(new URL(`./reference-pages/${name}.html`, import.meta.url)),
    "utf8",
  );
}

function railsTitle(name: PageName) {
  return railsPage(name).match(/<title>([^<]*)<\/title>/)?.[1] ?? "";
}

const pages: Record<PageName, { view: ReactNode; title: string }> = {
  "400": { view: <BadRequestView />, title: BAD_REQUEST_TITLE },
  "404": { view: <NoSignalView />, title: NO_SIGNAL_TITLE },
  "406": { view: <UnsupportedBrowserView />, title: UNSUPPORTED_BROWSER_TITLE },
  "422": { view: <StaleFormView />, title: STALE_FORM_TITLE },
  "500": { view: <OurFaultView />, title: OUR_FAULT_TITLE },
};

describe("the signal pages", () => {
  for (const [name, page] of Object.entries(pages)) {
    it(`${name} says what the Rails page says`, () => {
      const ours = visibleText(renderToStaticMarkup(page.view));
      const rails = visibleText(railsPage(name as PageName));
      expect(ours).toBe(rails);
    });

    it(`${name} carries the Rails tab title`, () => {
      expect(page.title).toBe(railsTitle(name as PageName));
    });

    it(`${name} stays out of search`, () => {
      const html =
        name === "400" || name === "406" || name === "422"
          ? errorDocument(name)
          : renderToStaticMarkup(page.view);
      expect(html).toContain('name="robots"');
      expect(html).toContain("noindex, nofollow");
    });
  }

  it("the app's not-found route answers with the 404 title", () => {
    expect(notFoundMetadata.title).toBe(railsTitle("404"));
  });

  it("the 404 shows the address once the page is live in a browser", () => {
    const html = renderToStaticMarkup(<NoSignalView />);
    expect(html).toMatch(/PATH <b>—<\/b>/);
  });

  it("the 500 shows the time it broke once the page is live in a browser", () => {
    const html = renderToStaticMarkup(<OurFaultView />);
    expect(html).toMatch(/TIME <b>—<\/b>/);
  });

  it("the 400 shows the address once the page is live in a browser", () => {
    const html = renderToStaticMarkup(<BadRequestView />);
    expect(html).toMatch(/PATH <b id="path">—<\/b>/);
  });

  it("the 406 shows the browser once the page is live in a browser", () => {
    const html = renderToStaticMarkup(<UnsupportedBrowserView />);
    expect(html).toMatch(/BROWSER <b id="browser">—<\/b>/);
  });

  it("the 422 shows where the form came from once the page is live", () => {
    const html = renderToStaticMarkup(<StaleFormView />);
    expect(html).toMatch(/FROM <b id="from">—<\/b>/);
    expect(html).toContain('id="again"');
  });
});
