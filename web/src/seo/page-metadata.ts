import type { Metadata } from "next";
import { OG_IMAGE_ALT } from "@/landing/seo";

export const OG_SITE_NAME = "SITUATION";

export const OG_IMAGE_PATH = "/og.png";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export type PublicPageSeo = {
  path: string;
  title: string;
  description: string;
  shareDescription?: string;
};

export function publicPageMetadata({
  path,
  title,
  description,
  shareDescription = description,
}: PublicPageSeo): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: OG_SITE_NAME,
      title,
      description: shareDescription,
      url: path,
      images: [
        {
          url: OG_IMAGE_PATH,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          alt: OG_IMAGE_ALT,
        },
      ],
    },
    twitter: { card: "summary_large_image" },
  };
}
