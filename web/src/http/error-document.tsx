import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";
import {
  BAD_REQUEST_TITLE,
  BadRequestView,
  BUSY_TITLE,
  BusyView,
  STALE_FORM_TITLE,
  StaleFormView,
  UNSUPPORTED_BROWSER_TITLE,
  UnsupportedBrowserView,
} from "@/app/error-pieces";
import { nonceOf } from "@/http/csp";
import { renderToHtml } from "./render";

export const ERROR_STATUSES = ["400", "406", "422", "503"] as const;
export type ErrorStatus = (typeof ERROR_STATUSES)[number];

export function isErrorStatus(value: string): value is ErrorStatus {
  return (ERROR_STATUSES as readonly string[]).includes(value);
}

const TOKEN_DECLARATION = /--(?:color|font|ease)-[\w-]+\s*:\s*[^;{}]+;/g;

export function themeTokens(css: string) {
  const declarations = (css.match(TOKEN_DECLARATION) ?? []).map((declaration) =>
    declaration.replace(/\s+/g, " ").trim(),
  );
  return `:root{${declarations.join("")}}`;
}

const GLOBALS_CSS = readFileSync(
  join(process.cwd(), "src/app/globals.css"),
  "utf8",
);

const TOKENS = themeTokens(GLOBALS_CSS);

const FONTS = `@font-face{font-family:"Barlow";src:url("/fonts/barlow-400.woff2") format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"Barlow Condensed";src:url("/fonts/barlow-condensed-700.woff2") format("woff2");font-weight:700;font-display:swap}
@font-face{font-family:"JetBrains Mono";src:url("/fonts/jetbrains-mono.woff2") format("woff2");font-weight:400 700;font-display:swap}`;

const BASE = `*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--color-ground);color:var(--color-text);font:16px/1.5 var(--font-sans)}`;

const PAGE_CSS = readFileSync(join(process.cwd(), "src/app/error.css"), "utf8");

const PATH_SCRIPT = `try{document.getElementById("path").textContent=location.pathname}catch(e){}`;
const BROWSER_SCRIPT = `try{var a=navigator.userAgent;if(a)document.getElementById("browser").textContent=a.slice(0,40)}catch(e){}`;
const STALE_FORM_SCRIPT = `try{var r=document.referrer;if(r){var u=new URL(r);if(u.origin===location.origin){document.getElementById("again").href=r;document.getElementById("from").textContent=u.pathname}}}catch(e){}`;

type ErrorPage = {
  title: string;
  view: ReactElement;
  script: string;
};

const PAGES: Record<ErrorStatus, ErrorPage> = {
  "400": {
    title: BAD_REQUEST_TITLE,
    view: <BadRequestView />,
    script: PATH_SCRIPT,
  },
  "406": {
    title: UNSUPPORTED_BROWSER_TITLE,
    view: <UnsupportedBrowserView />,
    script: BROWSER_SCRIPT,
  },
  "422": {
    title: STALE_FORM_TITLE,
    view: <StaleFormView />,
    script: STALE_FORM_SCRIPT,
  },
  "503": {
    title: BUSY_TITLE,
    view: <BusyView />,
    script: PATH_SCRIPT,
  },
};

export function errorDocument(status: ErrorStatus, nonce?: string | null) {
  const page = PAGES[status];
  const carried = nonceOf(nonce);
  const attribute = carried ? ` nonce="${carried}"` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${page.title}</title>
<meta name="viewport" content="initial-scale=1, width=device-width">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>${TOKENS}${FONTS}${BASE}${PAGE_CSS}</style>
</head>
<body>
${renderToHtml(page.view)}
<script${attribute}>${page.script}</script>
</body>
</html>`;
}

export function errorResponse(status: ErrorStatus, nonce?: string | null) {
  return new Response(errorDocument(status, nonce), {
    status: Number(status),
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
