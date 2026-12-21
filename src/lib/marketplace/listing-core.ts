import "server-only";
import { revalidatePath } from "next/cache";
import { adminClient } from "@/lib/supabase/admin";
import { ActionError, firstIssue, friendly, parseId } from "./admin-guard";
import { priceCentsSchema } from "./listing-input";
import { freeSlug, slugFitsName, slugify } from "./slug";
import { nextDrop } from "@/lib/crm/price-drop";

/** Listing lookups and changes shared by the character-page actions and the marketplace admin actions. Callers must have passed requireAdmin() first. */

export interface ListingRow {
  id: string;
  name: string;
  price_cents: number;
  status: string;
  reserved_until: string | null;
  source_character_id: string;
  full_assets: unknown;
}
const LISTING_COLUMNS = "id, name, price_cents, status, reserved_until, source_character_id, full_assets";

export async function loadListing(listingId: string): Promise<ListingRow> {
  const { data } = await adminClient().from("marketplace_listings").select(LISTING_COLUMNS).eq("id", listingId).maybeSingle();
  if (!data) throw new ActionError("That listing couldn't be found.");
  return data as ListingRow;
}

/** A sold persona belongs to its buyer: nothing about it changes. */
export function mustNotBeSold(l: ListingRow) {
  if (l.status === "sold") throw new ActionError("This persona is sold, so it can't be changed.");
}

/** True while someone's checkout hold is still running (an expired hold doesn't count). */
export function holdIsLive(l: ListingRow) {
  return l.status === "reserved" && !!l.reserved_until && new Date(l.reserved_until).getTime() > Date.now();
}

/** Refreshes every page that shows this listing: the public grid, the admin characters grid and the character page. */
export function revalidateListing(characterId: string) {
  revalidatePath("/marketplace");
  revalidatePath("/characters");
  revalidatePath(`/characters/${characterId}`);
}

/** Validates and saves a new price. Someone mid-checkout keeps the price they saw (the database holds it for them). */
export async function savePrice(listingId: unknown, priceCents: unknown): Promise<void> {
  const id = parseId(listingId);
  const price = priceCentsSchema.safeParse(priceCents);
  if (!price.success) throw new ActionError(firstIssue(price.error));
  const l = await loadListing(id);
  mustNotBeSold(l);
  const { error } = await adminClient().from("marketplace_listings").update({ price_cents: price.data }).eq("id", id);
  if (error) throw new ActionError(friendly(error.message));
  if (l.status !== "draft" && price.data !== l.price_cents) await recordPriceDrop(id, l.price_cents, price.data);
  revalidateListing(l.source_character_id);
}

/**
 * Remembers what a listing on show cost before its price went down (Admin → CRM → Price Drop emails the people who
 * viewed her). Never stops a price change: before migration 0049 the columns don't exist and nothing is recorded.
 */
export async function recordPriceDrop(id: string, oldCents: number, newCents: number) {
  try {
    const db = adminClient();
    const { data, error } = await db.from("marketplace_listings").select("price_drop_from_cents, price_dropped_at").eq("id", id).maybeSingle();
    if (error || !data) return;
    const prev = { fromCents: (data.price_drop_from_cents as number | null) ?? null, droppedAt: (data.price_dropped_at as string | null) ?? null };
    const next = nextDrop(prev, oldCents, newCents);
    if (next.fromCents === prev.fromCents && next.droppedAt === prev.droppedAt) return;
    await db.from("marketplace_listings").update({ price_drop_from_cents: next.fromCents, price_dropped_at: next.droppedAt }).eq("id", id);
  } catch {
    // The price itself is saved; only the drop record is missing.
  }
}

/**
 * Gives a listing on show its readable address (/marketplace/<slug>), or a new one when her name changed, keeping the
 * old one in old_slugs so links to it still redirect. Returns her slug (null when migration 0044 isn't run yet: then her
 * address stays her id and nothing fails). Two listings racing for one slug: the unique index refuses one, it retries.
 */
export async function syncListingSlug(listingId: string, name: string): Promise<string | null> {
  // Never let the address stop a publish or a save: without one her page is at her id, as before.
  try {
    return await assignSlug(listingId, name);
  } catch {
    return null;
  }
}

async function assignSlug(listingId: string, name: string): Promise<string | null> {
  const db = adminClient();
  const { data, error } = await db.from("marketplace_listings").select("slug, old_slugs").eq("id", listingId).maybeSingle();
  if (error || !data) return null;
  const row = data as { slug: string | null; old_slugs: string[] | null };
  if (slugFitsName(row.slug, name)) return row.slug;
  for (let attempt = 0; attempt < 3; attempt++) {
    const base = slugify(name);
    const { data: taken } = await db.from("marketplace_listings").select("slug").like("slug", `${base}%`).neq("id", listingId);
    // Her own old addresses can be reused (a rename back), so they don't count as taken.
    const slug = freeSlug(name, (taken ?? []).map((t) => (t as { slug: string }).slug).filter(Boolean));
    const old = [...new Set([...(row.old_slugs ?? []), ...(row.slug ? [row.slug] : [])])].filter((s) => s !== slug);
    const { error: e } = await db.from("marketplace_listings").update({ slug, old_slugs: old }).eq("id", listingId);
    if (!e) {
      revalidatePath(`/marketplace/${slug}`);
      return slug;
    }
    if (!/duplicate|unique/i.test(e.message)) return null;
  }
  return null;
}
