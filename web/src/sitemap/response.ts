import { issuedDays } from "@/daily/archive";
import { getDb } from "@/db/server";
import { sitemapDocument } from "./sitemap";

export const sitemapResponse = async () =>
  new Response(sitemapDocument(process.env, await issuedDays(getDb())), {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
