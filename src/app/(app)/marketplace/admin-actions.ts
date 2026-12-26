"use server";

import { adminClient } from "@/lib/supabase/admin";
import { firstIssue, friendly, parseId, run, ActionError, type Result } from "@/lib/marketplace/admin-guard";
import { holdIsLive, loadListing, mustNotBeSold, recordPriceDrop, revalidateListing, savePrice } from "@/lib/marketplace/listing-core";
import { listPriceRows, type PriceRow } from "@/lib/marketplace/admin-data";
import { priceCentsSchema, publicProfileSchema } from "@/lib/marketplace/listing-input";
import { MAX_COUNT, type PriceChange } from "@/lib/marketplace/bulk-prices";

/**
 * Admin controls on marketplace cards: delist, relist and change the price. Each action starts with the server-side
 * admin check (inside run()), so a non-admin who calls one directly is refused before any data is touched.
 */

const HOLD_MESSAGE = "Someone is checking out with this persona right now. Try again in a few minutes.";

/** Takes a live persona off the marketplace. She goes back to the admin's Characters page. Can be relisted later. */
export async function delistListing(listingId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    if (l.status === "sold") throw new ActionError("Sold personas belong to their buyer and can't be delisted.");
    if (holdIsLive(l)) throw new ActionError(HOLD_MESSAGE);
    if (l.status === "draft") throw new ActionError("This persona isn't on the marketplace yet, so there is nothing to delist.");
    if (l.status === "delisted") return {};
    // An expired hold (status still 'reserved') is fine: the database clears it as the status changes.
    const { error } = await adminClient().from("marketplace_listings").update({ status: "delisted" }).eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    revalidateListing(l.source_character_id);
    return {};
  }, "admin-actions");
}

/** True when the listing holds a taken snapshot: at least one stored full-size file path. */
function hasSnapshot(fullAssets: unknown): boolean {
  if (!fullAssets || typeof fullAssets !== "object") return false;
  return Object.values(fullAssets).some((v) => (Array.isArray(v) ? v.some((p) => typeof p === "string" && p) : typeof v === "string" && !!v));
}

/** Puts a delisted persona back on the marketplace with its existing snapshot and previews. */
export async function relistListing(listingId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    mustNotBeSold(l);
    if (l.status !== "delisted") throw new ActionError("Only delisted personas can be relisted.");
    const db = adminClient();
    const { data: imgs } = await db.from("listing_images").select("id").eq("listing_id", id).limit(1);
    if (!hasSnapshot(l.full_assets) || !imgs?.length) {
      throw new ActionError("This listing isn't ready to go live. Open the character and press Publish.");
    }
    const { error } = await db.from("marketplace_listings").update({ status: "available" }).eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    revalidateListing(l.source_character_id);
    return {};
  }, "admin-actions");
}

/** Changes the price of an unsold persona. Someone mid-checkout still pays the price they saw. */
export async function setListingPrice(listingId: string, priceCents: number): Promise<Result> {
  return run(async () => {
    await savePrice(listingId, priceCents);
    return {};
  }, "admin-actions");
}

/** Every unsold listing with its price, compare price and views, for the "Edit prices" pop-up. */
export async function loadPriceTable(): Promise<Result<{ rows: PriceRow[] }>> {
  return run(async () => {
    try {
      return { rows: await listPriceRows() };
    } catch {
      throw new ActionError("Couldn't load your listings. Try again.");
    }
  }, "admin-actions");
}

const MAX_BULK = 500;
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_COUNT;
const compareSchema = publicProfileSchema.shape.compareCents;

/**
 * Saves the "Edit prices" pop-up: new prices, compare prices, views and likes for many listings at once (any of them
 * alone is fine). Views and likes are the totals her page shows; real ones keep adding on top. All go live straight away,
 * like the price on a card (a live listing's unpublished edits get the new compare price too, so publishing them later
 * doesn't undo it). Someone mid-checkout keeps the price they saw. Sold listings are refused. Each listing is saved on
 * its own, so one failure doesn't stop the rest; failures come back by name.
 */
export async function saveListingPrices(changes: PriceChange[]): Promise<Result<{ saved: number; failed: { id: string; name: string; error: string }[] }>> {
  return run(async () => {
    if (!Array.isArray(changes) || changes.length === 0) throw new ActionError("Nothing to save.");
    if (changes.length > MAX_BULK) throw new ActionError(`Save up to ${MAX_BULK} listings at a time.`);
    const db = adminClient();
    const failed: { id: string; name: string; error: string }[] = [];
    const touched = new Set<string>();
    let saved = 0;
    for (const c of changes) {
      const id = parseId(c?.id);
      let name = "";
      try {
        const patch: Record<string, unknown> = {};
        if (c.priceCents !== undefined) {
          const p = priceCentsSchema.safeParse(c.priceCents);
          if (!p.success) throw new ActionError(firstIssue(p.error));
          patch.price_cents = p.data;
        }
        const read = (cols: string) => db.from("marketplace_listings").select(cols).eq("id", id).maybeSingle();
        // draft comes with migration 0044; before it, read without it.
        let { data, error } = await read("name, status, price_cents, source_character_id, public_profile, draft");
        if (error) ({ data, error } = await read("name, status, price_cents, source_character_id, public_profile"));
        if (error || !data) throw new ActionError("That listing couldn't be found.");
        const row = data as unknown as { name: string; status: string; price_cents: number; source_character_id: string; public_profile: Record<string, unknown> | null; draft?: { publicProfile?: Record<string, unknown> } | null };
        name = row.name;
        if (row.status === "sold") throw new ActionError("This persona is sold, so it can't be changed.");
        if (c.compareCents !== undefined) {
          const v = compareSchema.safeParse(c.compareCents);
          if (!v.success) throw new ActionError(firstIssue(v.error));
          patch.public_profile = { ...(row.public_profile ?? {}), compareCents: v.data ?? null };
          if (row.draft && typeof row.draft === "object" && row.draft.publicProfile) {
            patch.draft = { ...row.draft, publicProfile: { ...row.draft.publicProfile, compareCents: v.data ?? null } };
          }
        }
        const counts = c.views !== undefined || c.likes !== undefined;
        if (counts && !(isCount(c.views) && isCount(c.likes))) throw new ActionError("Enter views and likes as whole numbers, 0 or more.");
        if (!Object.keys(patch).length && !counts) continue;
        if (Object.keys(patch).length) {
          const { error: e } = await db.from("marketplace_listings").update(patch).eq("id", id);
          if (e) throw new ActionError(friendly(e.message));
        }
        if (counts) {
          // Stores the difference from her real counts, so new real views and hearts keep adding on top.
          const { error: e } = await db.rpc("set_listing_counts", { p_listing: id, p_views: c.views, p_likes: c.likes });
          if (e) throw new ActionError(/set_listing_counts|PGRST202/.test(`${e.code} ${e.message}`) ? "Views and likes need migration 0046." : "Couldn't save views and likes. Try again.");
        }
        // A lower price on a live listing is a Price Drop (Admin → CRM → Price Drop).
        if (typeof patch.price_cents === "number" && row.status !== "draft" && patch.price_cents !== row.price_cents) await recordPriceDrop(id, row.price_cents, patch.price_cents);
        touched.add(row.source_character_id);
        saved++;
      } catch (e) {
        failed.push({ id, name, error: e instanceof ActionError ? e.message : "Couldn't save that. Try again." });
      }
    }
    for (const characterId of touched) revalidateListing(characterId);
    return { saved, failed };
  }, "admin-actions");
}
