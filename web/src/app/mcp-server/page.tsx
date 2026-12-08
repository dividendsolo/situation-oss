import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, siteOrigin } from "@/app/site-head";
import { SitePage } from "@/app/site-page";
import { SITE_ID } from "@/landing/seo";
import {
  MCP_BAR,
  MCP_CONNECT,
  MCP_DESCRIPTION,
  MCP_GLAMA_NAME,
  MCP_GLAMA_URL,
  MCP_HEADING,
  MCP_KEY_LEAD,
  MCP_KEY_NOTE,
  MCP_LEAD,
  MCP_LISTINGS_LEAD,
  MCP_LIVE_LEAD,
  MCP_PATH,
  MCP_REGISTRY_NAME,
  MCP_REGISTRY_URL,
  MCP_TITLE,
  MCP_TOOLS_LEAD,
  MCP_URL_PATH,
} from "@/mcp/copy";
import { TOOLS } from "@/mcp/server";
import { publicPageMetadata } from "@/seo/page-metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: MCP_PATH,
  title: MCP_TITLE,
  description: MCP_DESCRIPTION,
});

const body = "text-base leading-relaxed text-body";
const head = "mt-10 font-display text-2xl font-semibold text-text";
const block =
  "mt-4 overflow-x-auto rounded border border-rule bg-raised px-4 py-3 font-mono text-sm text-text";
const link =
  "break-words font-mono text-sm text-amber underline underline-offset-4 hover:text-text";

export default function McpServerPage() {
  const origin = siteOrigin();
  const url = `${origin}${MCP_PATH}`;
  return (
    <SitePage
      bar={MCP_BAR}
      nav={
        <Link
          href="/desk"
          className="inline-flex min-h-11 items-center hover:text-amber"
        >
          Back to the desk
        </Link>
      }
    >
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: MCP_HEADING,
          description: MCP_DESCRIPTION,
          url,
          isPartOf: { "@id": SITE_ID },
        }}
      />
      <main className="mx-auto w-full max-w-3xl px-10 py-16 max-[860px]:px-5 max-[860px]:py-10">
        <h1 className="font-display text-5xl font-semibold tracking-[0.01em] text-text max-[860px]:text-4xl">
          {MCP_HEADING}
        </h1>
        <p className={`mt-6 text-lg ${body}`}>{MCP_LEAD}</p>

        <h2 className={head}>The server</h2>
        <p className={`mt-4 ${body}`}>{MCP_CONNECT}</p>
        <pre className={block}>
          <code>{`${origin}${MCP_URL_PATH}`}</code>
        </pre>
        <p className={`mt-4 ${body}`}>{MCP_KEY_LEAD}</p>
        <pre className={block}>
          <code>{"Authorization: Bearer sit_yourkey"}</code>
        </pre>
        <p className={`mt-4 ${body}`}>{MCP_KEY_NOTE}</p>

        <h2 className={head}>Listings</h2>
        <p className={`mt-4 ${body}`}>{MCP_LISTINGS_LEAD}</p>
        <ul className="mt-4 space-y-3">
          <li className={body}>
            <a href={MCP_REGISTRY_URL} className={link}>
              {MCP_REGISTRY_NAME}
            </a>
          </li>
          <li className={body}>
            <a href={MCP_GLAMA_URL} className={link}>
              {MCP_GLAMA_NAME}
            </a>
          </li>
        </ul>

        <h2 className={head}>Live access</h2>
        <p className={`mt-4 ${body}`}>{MCP_LIVE_LEAD}</p>
        <pre className={block}>
          <code>{`get_live(plan: "monthly")\nget_live(plan: "monthly", confirmPaymentSpend: true)`}</code>
        </pre>

        <h2 className={head}>The tools</h2>
        <p className={`mt-4 ${body}`}>{MCP_TOOLS_LEAD}</p>
        <ul className="mt-4 space-y-3">
          {TOOLS.map((tool) => (
            <li key={tool.name} className={body}>
              <span className="font-mono text-sm text-amber">{tool.name}</span>
              <span className="text-muted"> · </span>
              {tool.description}
            </li>
          ))}
        </ul>
      </main>
    </SitePage>
  );
}
