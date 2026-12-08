import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BAD_REQUEST_TITLE,
  BUSY_TITLE,
  STALE_FORM_TITLE,
  UNSUPPORTED_BROWSER_TITLE,
} from "@/app/error-pieces";
import {
  ERROR_STATUSES,
  errorDocument,
  errorResponse,
  themeTokens,
} from "./error-document";

const GLOBALS_CSS = readFileSync(
  join(process.cwd(), "src/app/globals.css"),
  "utf8",
);

const expected = {
  "400": {
    title: BAD_REQUEST_TITLE,
    text: [
      "BAD REQUEST // 400 // THE DESK COULD NOT READ THAT",
      "That request",
      "did not parse.",
    ],
  },
  "406": {
    title: UNSUPPORTED_BROWSER_TITLE,
    text: [
      "UNSUPPORTED // 406 // THIS BROWSER IS TOO OLD FOR THE DESK",
      "Browser",
      "not supported.",
    ],
  },
  "422": {
    title: STALE_FORM_TITLE,
    text: ["EXPIRED // 422 // THE FORM WENT STALE", "That form", "went stale."],
  },
  "503": {
    title: BUSY_TITLE,
    text: [
      "BUSY // 503 // THE DESK IS CATCHING UP",
      "One moment.",
      "catching up.",
    ],
  },
} as const;

describe("the error documents", () => {
  for (const status of ERROR_STATUSES) {
    it(`serves the ${status} page with its own status and title`, async () => {
      const response = errorResponse(status);
      expect(response.status).toBe(Number(status));
      expect(response.headers.get("content-type")).toBe(
        "text/html; charset=utf-8",
      );
      const html = await response.text();
      expect(html.startsWith("<!doctype html>")).toBe(true);
      expect(html).toContain(`<title>${expected[status].title}</title>`);
      for (const word of expected[status].text) expect(html).toContain(word);
    });

    it(`styles the ${status} page from the error pieces`, () => {
      const html = errorDocument(status);
      expect(html).toContain(themeTokens(GLOBALS_CSS));
      expect(html).toContain("--color-amber:");
      expect(html).toContain("--ease-out:");
      expect(html).toContain(".signal-page");
      expect(html).toContain(".signal-bar");
    });
  }

  it("carries the skin's tokens as globals.css declares them", () => {
    const tokens = themeTokens(GLOBALS_CSS);
    expect(GLOBALS_CSS).toContain("--color-amber:");
    expect(errorDocument("422")).toContain(tokens);
  });

  it("takes only the color, font and easing declarations of a stylesheet", () => {
    const tokens = themeTokens(
      "@theme{--color-amber:var(--amber);--font-mono:var(--font-jetbrains-mono),monospace;--radius-sm:2px;}:root{--ease-out:cubic-bezier(0.23, 1, 0.32, 1);}body{color:var(--color-text)}",
    );
    expect(tokens).toBe(
      ":root{--color-amber:var(--amber);--font-mono:var(--font-jetbrains-mono),monospace;--ease-out:cubic-bezier(0.23, 1, 0.32, 1);}",
    );
  });

  it("fills the browser-only readouts the way the Rails pages did", () => {
    expect(errorDocument("400")).toContain('id="path"');
    expect(errorDocument("400")).toContain("location.pathname");
    expect(errorDocument("503")).toContain('id="path"');
    expect(errorDocument("503")).toContain("location.pathname");
    expect(errorDocument("406")).toContain("navigator.userAgent");
    expect(errorDocument("422")).toContain("document.referrer");
  });

  it("puts the request's nonce on the document's own script", async () => {
    expect(errorDocument("400", "abc")).toContain('<script nonce="abc">');
    expect(await errorResponse("400", "abc").text()).toContain(
      '<script nonce="abc">',
    );
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import {
  BadRequestView,
  BusyView,
  StaleFormView,
  UnsupportedBrowserView,
} from "@/app/error-pieces";
import { renderToHtml } from "./render";

describe("the error document renderer", () => {
  for (const [name, view] of Object.entries({
    BadRequestView: <BadRequestView />,
    BusyView: <BusyView />,
    StaleFormView: <StaleFormView />,
    UnsupportedBrowserView: <UnsupportedBrowserView />,
  })) {
    it(`writes ${name} exactly as React does`, () => {
      expect(renderToHtml(view)).toBe(renderToStaticMarkup(view));
    });
  }
});
