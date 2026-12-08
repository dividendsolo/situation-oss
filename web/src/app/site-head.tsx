import { siteJsonLd } from "@/landing/seo";
import { type DeployEnv, SITE_DOMAIN } from "@/share/site";
import { Breadcrumbs } from "./breadcrumbs";
import { UnlessShareCard } from "./share-card-gate";

export const DEFAULT_SITE = `https://${SITE_DOMAIN}`;

export function siteOrigin(env: DeployEnv = process.env) {
  try {
    return new URL(env.BETTER_AUTH_URL ?? DEFAULT_SITE).origin;
  } catch {
    return DEFAULT_SITE;
  }
}

export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json">{JSON.stringify(data)}</script>;
}

export function SiteHead({ site = siteOrigin() }: { site?: string }) {
  return (
    <UnlessShareCard>
      <JsonLd data={siteJsonLd()} />
      <Breadcrumbs site={site} />
    </UnlessShareCard>
  );
}
