import "server-only";
import { createClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { avatarsFor } from "@/lib/marketplace/avatar";

export interface LandingFace {
  id: string;
  name: string;
  url: string;
}

/** Signed links outlive the landing page's half-hour rebuild with room to spare. */
const SIGNED_FOR_SECONDS = 2 * 3600;

/**
 * The cover pictures of the newest models for sale, for the row of faces above the landing page's View Models button. Read with
 * the public key and no cookies (so the landing page stays a cached page and the database's own rules decide what is
 * public); the service role only signs paths that came back that way. Empty when anything fails: the button then shows
 * without faces.
 */
export async function landingFaces(count = 3): Promise<LandingFace[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data: listings } = await supabase
      .from("marketplace_listings")
      .select("id, name")
      .eq("status", "available")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(count * 3);
    if (!listings?.length) return [];
    const { data: images } = await supabase
      .from("listing_images")
      .select("listing_id, storage_path, sort_order")
      .in("listing_id", listings.map((l) => l.id))
      .order("sort_order");
    const cover = new Map<string, string>();
    for (const img of images ?? []) if (!cover.has(img.listing_id)) cover.set(img.listing_id, img.storage_path);
    const picked = listings.filter((l) => cover.has(l.id)).slice(0, count);
    if (!picked.length) return [];
    const { data: signed } = await adminClient()
      .storage.from("marketplace-previews")
      .createSignedUrls(picked.map((l) => cover.get(l.id)!), SIGNED_FOR_SECONDS);
    const urlByPath = new Map((signed ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
    // Her profile photo when she has one, else her cover.
    const avatars = await avatarsFor(picked.map((l) => l.id), SIGNED_FOR_SECONDS);
    return picked.flatMap((l) => {
      const signedUrl = avatars.get(l.id)?.url ?? urlByPath.get(cover.get(l.id)!);
      return signedUrl ? [{ id: l.id, name: l.name, url: signedUrl }] : [];
    });
  } catch {
    return [];
  }
}
