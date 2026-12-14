import type { MetadataRoute } from "next";

// Search engines and AI answer engines: what they may crawl, and the pages we want them to find.
// robots.ts and sitemap.ts (src/app) are built from this file; tests/seo.test.ts checks it against the app's folders.

/** The one address the site should be found at. Other hosts (injektai.vercel.app, preview links) ask not to be crawled. */
export const SITE_URL = "https://modelspawn.com";
const CANONICAL_HOSTS = new Set(["modelspawn.com", "www.modelspawn.com"]);

/**
 * Never crawled: the signed-in app (every top-level folder of src/app/(app)), the API, sign-in callbacks and the
 * manifest's app-launch address. These already send signed-out visitors to /login; listing them stops crawlers wasting
 * time on those redirects and keeps account pages out of search results.
 */
export const PRIVATE_PATHS = [
  "/admin",
  "/art-to-real",
  "/billing",
  "/characters",
  "/director",
  "/generate",
  "/history",
  "/dashboard",
  "/home", // the old address of the dashboard; it now redirects to /dashboard
  "/inject",
  "/ledger",
  "/library",
  "/likeness",
  "/reference-sheet",
  "/settings",
  "/tokens",
  "/ugc",
  "/upgrade",
  "/usage",
  "/variants",
  "/api/",
  "/auth/",
  "/*?source=", // the home-screen app's start address (/?source=pwa), not a page of its own
];

type SitemapEntry = MetadataRoute.Sitemap[number];

/**
 * The public pages, most important first. Marketplace models are added from the database in sitemap.ts.
 * Adding a public page (a blog post, a comparison, a guide)? Add it here; tests/seo.test.ts fails until you do.
 */
export const PUBLIC_PAGES: { path: string; changeFrequency: SitemapEntry["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/how-it-works", changeFrequency: "monthly", priority: 0.9 },
  { path: "/marketplace", changeFrequency: "daily", priority: 0.9 },
  { path: "/about", changeFrequency: "monthly", priority: 0.7 },
  { path: "/signup", changeFrequency: "yearly", priority: 0.7 },
  { path: "/guides/getting-started", changeFrequency: "monthly", priority: 0.7 },
  { path: "/guides/telegram-payments", changeFrequency: "monthly", priority: 0.5 },
  { path: "/get-a-key", changeFrequency: "monthly", priority: 0.5 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
];

/** Public pages kept out of the sitemap on purpose (they are noindex). Every other public page must be in PUBLIC_PAGES. */
export const NOT_IN_SITEMAP = ["/login", "/unsubscribe"];

/** True for modelspawn.com (with or without www, any port), false for every other host. */
export function isCanonicalHost(host: string | null | undefined): boolean {
  if (!host) return false;
  return CANONICAL_HOSTS.has(host.toLowerCase().replace(/:\d+$/, ""));
}

/**
 * The robots rules for a request to `host`. On modelspawn.com everyone, AI crawlers included, may read the public
 * pages; on any other host (the vercel.app address, preview deployments, local) nothing may be crawled, so search
 * results never show a second copy of the site.
 */
export function robotsFor(host: string | null | undefined): MetadataRoute.Robots {
  if (!isCanonicalHost(host)) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
