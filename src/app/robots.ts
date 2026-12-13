import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { robotsFor } from "@/lib/seo";

/**
 * /robots.txt. Built per request from the host, so modelspawn.com invites crawlers (search and AI answer engines) to the
 * public pages and keeps them out of the app, while the vercel.app address and preview links ask not to be crawled at
 * all. The rules are in src/lib/seo.ts.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  return robotsFor(h.get("x-forwarded-host") ?? h.get("host"));
}
