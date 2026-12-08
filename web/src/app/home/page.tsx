import type { Metadata } from "next";
import { currentVisitor } from "@/desk/visitor";
import {
  LANDING_TITLE,
  OG_DESCRIPTION,
  SITUATION_DESCRIPTION,
} from "@/landing/seo";
import { publicPageMetadata } from "@/seo/page-metadata";
import "../landing/landing.css";
import { LandingPage } from "../landing/landing-page";
import type { Query } from "../landing/landing-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = publicPageMetadata({
  path: "/",
  title: LANDING_TITLE,
  description: SITUATION_DESCRIPTION,
  shareDescription: OG_DESCRIPTION,
});

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const query = await searchParams;
  const now = new Date();
  const visitor = await currentVisitor(now);
  return await LandingPage({ query, now, visitor });
}
