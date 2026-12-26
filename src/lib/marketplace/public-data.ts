import "server-only";
import { notFound } from "next/navigation";
import { adminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import type { MarketCounts, PublicListing } from "./view";
import { previewVideoFor } from "./video";
import { avatarsFor } from "./avatar";
import { compareFor, previewSourceOf } from "./listing-input";
import { isSlug, isUuid } from "./slug";
import { readLooks } from "./looks";
import { pickMoreModels, type MoreModel } from "./more-models";
import { getListingStats } from "./stats";

// Only these columns may be read by the public (the database refuses any other), so they are named out loud.
const BASE_COLUMNS = "id, name, price_cents, currency, status, reserved_until, published_at, sold_at, public_profile";
// slug and old_slugs come with migration 0044. Until it is run the select fails on them, so the pages read without them
// (her address is then her id, as before) instead of breaking.
const COLUMNS = `${BASE_COLUMNS}, slug, old_slugs`;
const missingSlugs = (e: { message?: string; code?: string } | null) => !!e && (e.code === "42703" || /slug/i.test(e.message ?? ""));

type Row = {
  id: string;
  slug?: string | null;
  old_slugs?: string[] | null;
  name: string;
  price_cents: number;
  status: PublicListing["status"];
  reserved_until: string | null;
  published_at: string | null;
  sold_at: string | null;
  public_profile: { tagline?: string; bio?: string; tags?: string[]; looks?: unknown; compareCents?: number | null } | null;
};

const SIGNED_FOR_SECONDS = 3600;

/** A persona is on show when it's for sale, sold, or its checkout hold has run out (so it's for sale again). */
function toPublic(r: Row, images: PublicListing["images"]): PublicListing | null {
  const lapsed = r.status === "reserved" && !!r.reserved_until && new Date(r.reserved_until).getTime() <= Date.now();
  const state = r.status === "sold" ? "sold" : r.status === "available" || lapsed ? "available" : null;
  if (!state) return null;
  const p = r.public_profile ?? {};
  return {
    id: r.id,
    slug: r.slug ?? null,
    name: r.name,
    priceCents: r.price_cents,
    status: r.status,
    state,
    holdActive: r.status === "reserved" && !lapsed,
    publishedAt: r.published_at,
    soldAt: r.sold_at,
    tagline: typeof p.tagline === "string" ? p.tagline : "",
    bio: typeof p.bio === "string" ? p.bio : "",
    tags: Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === "string") : [],
    looks: readLooks(p.looks),
    images,
    compareCents: compareFor(typeof p.compareCents === "number" ? p.compareCents : null),
  };
}

/**
 * Preview pictures for some listings, in order, with links that work for an hour. The rows come through RLS (so only
 * public listings' pictures), and the service role only signs paths we already got that way.
 */
async function imagesFor(ids: string[], shownRefs?: Map<string, number>): Promise<Map<string, PublicListing["images"]>> {
  const out = new Map<string, PublicListing["images"]>();
  if (!ids.length) return out;
  const supabase = await createUserClient();
  const { data } = await supabase
    .from("listing_images")
    .select("id, listing_id, storage_path, sort_order")
    .in("listing_id", ids)
    .order("sort_order");
  const rows = data ?? [];
  if (!rows.length) return out;
  const { data: signed } = await adminClient()
    .storage.from("marketplace-previews")
    .createSignedUrls(rows.map((r) => r.storage_path), SIGNED_FOR_SECONDS);
  const urlByPath = new Map((signed ?? []).flatMap((s) => (s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
  for (const r of rows) {
    const url = urlByPath.get(r.storage_path);
    if (!url) continue;
    const list = out.get(r.listing_id) ?? [];
    list.push({ id: r.id, url });
    if (shownRefs && previewSourceOf(r.storage_path)?.startsWith("reference:")) shownRefs.set(r.listing_id, (shownRefs.get(r.listing_id) ?? 0) + 1);
    out.set(r.listing_id, list);
  }
  return out;
}

/** How many reference photos the buyer of this listing gets (0 when it can't be read). Service role: call only for a listing the public can see. */
async function referenceCount(id: string): Promise<number> {
  try {
    const { data } = await adminClient().from("marketplace_listings").select("full_assets").eq("id", id).maybeSingle();
    const refs = (data as { full_assets?: { references?: unknown } } | null)?.full_assets?.references;
    return Array.isArray(refs) ? refs.filter((r) => typeof r === "string" && r).length : 0;
  } catch {
    return 0;
  }
}

/** Everything on the shelf: available first (newest first), then sold (most recently sold first). */
export async function listPublicListings(): Promise<PublicListing[]> {
  const supabase = await createUserClient();
  const read = (cols: string) =>
    supabase.from("marketplace_listings").select(cols).in("status", ["available", "sold", "reserved"]).order("published_at", { ascending: false, nullsFirst: false });
  let { data, error } = await read(COLUMNS);
  if (missingSlugs(error)) ({ data, error } = await read(BASE_COLUMNS));
  const rows = (data ?? []) as unknown as Row[];
  const [images, avatars] = await Promise.all([imagesFor(rows.map((r) => r.id)), avatarsFor(rows.map((r) => r.id))]);
  const list = rows.flatMap((r) => {
    const l = toPublic(r, images.get(r.id) ?? []);
    return l ? [{ ...l, avatar: avatars.get(r.id)?.url ?? null }] : [];
  });
  const time = (l: PublicListing) => new Date((l.state === "sold" ? l.soldAt : l.publishedAt) ?? 0).getTime();
  return list.sort((a, b) => (a.state === b.state ? time(b) - time(a) : a.state === "available" ? -1 : 1));
}

/**
 * Which listing an address points to. `key` is her slug or her id. Returns her id and current slug, or `redirect` when
 * the address is an old one (her id once she has a slug, or a slug from before a rename). Null: no public listing there.
 */
export async function resolveListingKey(key: string): Promise<{ id: string; slug: string | null; redirect: boolean } | null> {
  const supabase = await createUserClient();
  if (isUuid(key)) {
    const { data, error } = await supabase.from("marketplace_listings").select("id, slug").eq("id", key).maybeSingle();
    if (missingSlugs(error)) return { id: key, slug: null, redirect: false };
    if (!data) return null;
    const row = data as { id: string; slug: string | null };
    return { id: row.id, slug: row.slug, redirect: !!row.slug };
  }
  if (!isSlug(key)) return null;
  const { data, error } = await supabase.from("marketplace_listings").select("id, slug").eq("slug", key).maybeSingle();
  if (error) return null;
  if (data) return { id: (data as { id: string }).id, slug: key, redirect: false };
  // An address from before she was renamed.
  const { data: old } = await supabase.from("marketplace_listings").select("id, slug").contains("old_slugs", [key]).limit(1).maybeSingle();
  if (!old) return null;
  const row = old as { id: string; slug: string | null };
  return { id: row.id, slug: row.slug, redirect: true };
}

/** One persona by id, or the 404 page when it isn't visible to the public (draft, delisted, held, or not real). */
export async function getPublicListing(id: string): Promise<PublicListing> {
  if (!isUuid(id)) notFound();
  const supabase = await createUserClient();
  let { data, error } = await supabase.from("marketplace_listings").select(COLUMNS).eq("id", id).maybeSingle();
  if (missingSlugs(error)) ({ data, error } = await supabase.from("marketplace_listings").select(BASE_COLUMNS).eq("id", id).maybeSingle());
  if (!data) notFound();
  const shownRefs = new Map<string, number>();
  const images = await imagesFor([id], shownRefs);
  const listing = toPublic(data as unknown as Row, images.get(id) ?? []);
  if (!listing) notFound();
  // Only now, once the row came back through the public rules: the video's path and her full files are hidden from
  // API users. Only the number of reference photos the buyer gets is read, never the files or their paths.
  const avatar = (await avatarsFor([id])).get(id)?.url ?? null;
  return { ...listing, avatar, ...await previewVideoFor(id), references: { total: await referenceCount(id), shown: shownRefs.get(id) ?? 0 } };
}

/**
 * Other models still for sale for a listing page's More Models, and how many are for sale in all (her included). The
 * page works without them, so any trouble just means none are shown.
 */
export async function moreModelsFor(current: PublicListing): Promise<{ models: MoreModel[]; total: number }> {
  try {
    const supabase = await createUserClient();
    const read = (cols: string) => supabase.from("marketplace_listings").select(cols).in("status", ["available", "reserved"]);
    let { data, error } = await read(COLUMNS);
    if (missingSlugs(error)) ({ data, error } = await read(BASE_COLUMNS));
    if (error) throw error;
    const rows = ((data ?? []) as unknown as Row[]).flatMap((r) => toPublic(r, []) ?? []).filter((l) => l.state === "available" && !l.holdActive);
    const picks = pickMoreModels(current, rows, await getListingStats(rows.map((l) => l.id)));
    const images = await imagesFor(picks.map((p) => p.listing.id));
    return {
      total: rows.length,
      models: picks.map(({ listing: l, reason }) => ({ id: l.id, slug: l.slug, name: l.name, tagline: l.tagline, priceCents: l.priceCents, image: images.get(l.id)?.[0]?.url ?? null, reason })),
    };
  } catch (e) {
    console.warn("[marketplace] more models unavailable", e instanceof Error ? e.message : e);
    return { models: [], total: 0 };
  }
}

/** How many are available and sold, straight from the database function (exact, even for signed-out visitors). */
export async function marketplaceCounts(): Promise<MarketCounts> {
  const supabase = await createUserClient();
  const { data } = await supabase.rpc("marketplace_counts");
  const row = Array.isArray(data) ? data[0] : data;
  return { available: Number(row?.available ?? 0), sold: Number(row?.sold ?? 0) };
}
