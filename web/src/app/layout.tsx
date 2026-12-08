import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { GetItLiveGoal } from "@/analytics/get-it-live-goal";
import { GoalsHead } from "@/analytics/goals-head";
import { ReplayHead } from "@/analytics/replay";
import { ScrollGoals } from "@/analytics/scroll-goals";
import { TrackerHead, trackedSite } from "@/analytics/tracker";
import { VisitorCookie } from "@/analytics/visitor-cookie";
import { CSP_NONCE_HEADER, nonceOf } from "@/http/csp";
import { SITE_TITLE, SITUATION_DESCRIPTION } from "@/landing/seo";
import { SiteHead, siteOrigin } from "./site-head";
import "./globals.css";

const ICON_VERSION = "v=scope3";

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: SITE_TITLE,
  description: SITUATION_DESCRIPTION,
  applicationName: "Situation",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: `/icon.png?${ICON_VERSION}`, type: "image/png" },
      { url: `/icon.svg?${ICON_VERSION}`, type: "image/svg+xml" },
    ],
    apple: `/icon.png?${ICON_VERSION}`,
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#121417",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const nonce = nonceOf((await headers()).get(CSP_NONCE_HEADER));
  return (
    <html lang="en" className="h-full">
      <head>
        <SiteHead />
        <GoalsHead nonce={nonce} />
        <TrackerHead />
        <ReplayHead />
      </head>
      <body className="flex min-h-full flex-col">
        <ScrollGoals site={trackedSite()} />
        <GetItLiveGoal site={trackedSite()} />
        <VisitorCookie site={trackedSite()} />
        {children}
      </body>
    </html>
  );
}
