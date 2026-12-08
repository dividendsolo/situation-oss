"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ABOUT_HEADING, AUTHOR_PATH } from "@/about/author";
import { CLOCK_HEADING } from "@/clock/seo";
import { DAILY_NAME, DAILY_PATH } from "@/daily/page-copy";
import { DESK_CRUMB } from "@/desk/seo";
import { SITE_NAME } from "@/landing/seo";
import { MCP_HEADING, MCP_PATH } from "@/mcp/copy";
import { DATA_HEADING } from "@/public-data/seo";
import { SEARCH_PAGES } from "@/search-pages/pages";
import { VS_PAGES } from "@/vs/pages";
import { MAP_NAME } from "./map/copy";

export const PAGE_CRUMBS: Record<string, string> = {
  [AUTHOR_PATH]: ABOUT_HEADING,
  "/changelog": "Changelog",
  "/clock": CLOCK_HEADING,
  "/data": DATA_HEADING,
  [DAILY_PATH]: DAILY_NAME,
  "/desk": DESK_CRUMB,
  [MCP_PATH]: MCP_HEADING,
  "/map": MAP_NAME,
  "/privacy": "Privacy",
  "/terms": "Terms",
  ...Object.fromEntries(SEARCH_PAGES.map((page) => [page.path, page.heading])),
  ...Object.fromEntries(VS_PAGES.map((page) => [page.path, page.heading])),
};

export type Crumb = { name: string; path: string };

export function breadcrumbList(site: string, trail: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: `${site}${crumb.path}`,
    })),
  };
}

export function breadcrumbJsonLd(site: string, path: string) {
  const name = PAGE_CRUMBS[path];
  if (name === undefined) return null;
  return breadcrumbList(site, [
    { name: SITE_NAME, path: "/" },
    { name, path },
  ]);
}

const separator = "px-2 text-muted";

export function BreadcrumbTrail({
  site,
  trail,
}: {
  site: string;
  trail: Crumb[];
}) {
  const page = trail.at(-1);
  if (page === undefined) return null;
  return (
    <>
      <nav aria-label="Breadcrumb" className="font-mono text-base text-muted">
        <ol className="flex flex-wrap items-center">
          {trail.slice(0, -1).map((crumb) => (
            <li key={crumb.path} className="flex items-center">
              <Link href={crumb.path} className="hover:text-amber">
                {crumb.name}
              </Link>
              <span aria-hidden="true" className={separator}>
                /
              </span>
            </li>
          ))}
          <li>
            <span aria-current="page">{page.name}</span>
          </li>
        </ol>
      </nav>
      <script type="application/ld+json">
        {JSON.stringify(breadcrumbList(site, trail))}
      </script>
    </>
  );
}

export function Breadcrumbs({ site }: { site: string }) {
  const data = breadcrumbJsonLd(site, usePathname() ?? "");
  return data ? (
    <script type="application/ld+json">{JSON.stringify(data)}</script>
  ) : null;
}
