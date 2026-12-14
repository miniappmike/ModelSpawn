import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { PUBLIC_PAGES, SITE_URL } from "@/lib/seo";
import { listingPath } from "@/lib/marketplace/slug";

// Rebuilt at most once an hour, so a newly published marketplace model shows up the same day.
export const revalidate = 3600;

/**
 * /sitemap.xml: every public page plus each marketplace model on show (for sale or sold). Read with the public key, so
 * the database's own rules decide what is public; if the read fails the sitemap still lists the fixed pages.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = PUBLIC_PAGES.map((p) => ({
    url: `${SITE_URL}${p.path === "/" ? "" : p.path}`,
    changeFrequency: p.changeFrequency,
    priority: p.priority,
  }));
  return [...pages, ...(await listingPages())];
}

async function listingPages(): Promise<MetadataRoute.Sitemap> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const read = (cols: string) =>
      supabase.from("marketplace_listings").select(cols).in("status", ["available", "sold", "reserved"]).order("published_at", { ascending: false, nullsFirst: false }).limit(5000);
    // slug comes with migration 0044; until then her address is her id.
    let { data, error } = await read("id, slug, status, published_at, sold_at");
    if (error) ({ data, error } = await read("id, status, published_at, sold_at"));
    if (error || !data) return [];
    const rows = data as unknown as { id: string; slug?: string | null; status: string; published_at: string | null; sold_at: string | null }[];
    return rows.map((l) => ({
      url: `${SITE_URL}${listingPath(l)}`,
      lastModified: (l.status === "sold" ? l.sold_at : l.published_at) ?? undefined,
      changeFrequency: "weekly" as const,
      priority: l.status === "sold" ? 0.3 : 0.6,
    }));
  } catch {
    return [];
  }
}
