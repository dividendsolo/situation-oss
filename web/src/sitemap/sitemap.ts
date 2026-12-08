import { AUTHOR_PATH } from "@/about/author";
import { siteOrigin } from "@/app/site-head";
import { readChangelog } from "@/changelog/log";
import { DAILY_PATH, dailyDayPath } from "@/daily/page-copy";
import { MCP_PATH } from "@/mcp/copy";
import { SEARCH_PAGES } from "@/search-pages/pages";
import type { DeployEnv } from "@/share/site";
import { VS_PAGES } from "@/vs/pages";

export const SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

export type SitemapUrl = { loc: string; lastmod?: string };

export type SitemapDay = { day: string };

const url = (loc: string, lastmod?: string): SitemapUrl =>
  lastmod ? { loc, lastmod } : { loc };

export function sitemapUrls(
  origin: string,
  changelogDay?: string,
  days: SitemapDay[] = [],
): SitemapUrl[] {
  return [
    url(`${origin}/`),
    url(`${origin}/desk`),
    url(`${origin}/changelog`, changelogDay),
    url(`${origin}${AUTHOR_PATH}`),
    url(`${origin}/clock`),
    url(`${origin}/map`),
    url(`${origin}/data`),
    url(`${origin}${DAILY_PATH}`),
    ...days.map(({ day }) => url(`${origin}${dailyDayPath(day)}`, day)),
    ...SEARCH_PAGES.map((page) => url(`${origin}${page.path}`)),
    ...VS_PAGES.map((page) => url(`${origin}${page.path}`)),
    url(`${origin}${MCP_PATH}`),
    url(`${origin}/privacy`),
    url(`${origin}/terms`),
  ];
}

const xmlUrl = ({ loc, lastmod }: SitemapUrl) =>
  [
    "  <url>",
    `    <loc>${loc}</loc>`,
    ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
    "  </url>",
  ].join("\n");

export const sitemapXml = (urls: SitemapUrl[]) =>
  `${[
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${SITEMAP_NAMESPACE}">`,
    ...urls.map(xmlUrl),
    "</urlset>",
  ].join("\n")}\n`;

export function sitemapDocument(
  env: DeployEnv = process.env,
  days: SitemapDay[] = [],
) {
  const [newest] = readChangelog();
  return sitemapXml(sitemapUrls(siteOrigin(env), newest?.day, days));
}
