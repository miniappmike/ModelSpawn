import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { previewSourceOf, type ListingStatus, type PreviewSource } from "./listing-input";
import { avatarsFor, type AvatarSource } from "@/lib/marketplace/avatar";
import { previewVideoFor } from "./video";
import { buildLibrary, readLooks, type LookLibrary, type Looks } from "./looks";
import { listingPath } from "./slug";
import { getListingStats } from "./stats";

/** What the admin's listing editor needs for one character. Only call after checking the caller is an admin. */
export interface EditorListing {
  id: string;
  name: string;
  priceCents: number;
  status: ListingStatus;
  /** True while someone's checkout hold is still running. */
  holdActive: boolean;
  publicProfile: { tagline?: string; bio?: string; tags?: string[]; looks?: Looks; compareCents?: number | null };
  /**
   * Edits saved on a listing that is already on show but not published yet (shoppers still see publicProfile).
   * Null when there are none, or before migration 0044.
   */
  draft: { name: string; publicProfile: EditorListing["publicProfile"]; savedAt: string } | null;
  /** Her address on the marketplace (slug or id). */
  path: string;
  /** `source`: which of her pictures it was made from (null for an upload). */
  previews: { id: string; url: string; source: PreviewSource | null }[];
  /** A link to her optional preview video, or null. */
  video: string | null;
  videoSpeed: number;
  /** Her profile photo for the round pictures (a link, and whether it's her character's or uploaded), or null. */
  avatar: { url: string; source: AvatarSource } | null;
}

function profileOf(raw: unknown): EditorListing["publicProfile"] {
  const p = (raw ?? {}) as EditorListing["publicProfile"] & { looks?: unknown };
  return { ...p, looks: readLooks(p.looks) };
}

function draftOf(raw: unknown): EditorListing["draft"] {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as { name?: unknown; publicProfile?: unknown; savedAt?: unknown };
  if (typeof d.name !== "string" || typeof d.savedAt !== "string") return null;
  return { name: d.name, publicProfile: profileOf(d.publicProfile), savedAt: d.savedAt };
}

export async function loadEditorListing(characterId: string): Promise<EditorListing | null> {
  const db = adminClient();
  const read = (cols: string) => db.from("marketplace_listings").select(cols).eq("source_character_id", characterId).order("created_at", { ascending: false }).limit(1);
  // draft and slug come with migration 0044; before it, read without them.
  let { data, error } = await read("id, name, price_cents, status, reserved_until, public_profile, draft, slug");
  if (error) ({ data, error } = await read("id, name, price_cents, status, reserved_until, public_profile"));
  const l = (data as unknown as { id: string; name: string; price_cents: number; status: ListingStatus; reserved_until: string | null; public_profile: unknown; draft?: unknown; slug?: string | null }[] | null)?.[0];
  if (!l) return null;
  const { data: imgs } = await db.from("listing_images").select("id, storage_path").eq("listing_id", l.id).order("sort_order");
  const rows = imgs ?? [];
  const { data: signed } = rows.length
    ? await db.storage.from("marketplace-previews").createSignedUrls(rows.map((r) => r.storage_path), 3600)
    : { data: [] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const [video, avatars] = await Promise.all([previewVideoFor(l.id), avatarsFor([l.id])]);
  return {
    id: l.id,
    name: l.name,
    priceCents: l.price_cents,
    status: l.status,
    holdActive: l.status === "reserved" && !!l.reserved_until && new Date(l.reserved_until).getTime() > Date.now(),
    publicProfile: profileOf(l.public_profile),
    draft: draftOf(l.draft),
    path: listingPath({ id: l.id, slug: l.slug }),
    previews: rows.flatMap((r) => (urlByPath.get(r.storage_path) ? [{ id: r.id, url: urlByPath.get(r.storage_path)!, source: previewSourceOf(r.storage_path) }] : [])),
    ...video,
    avatar: avatars.get(l.id) ?? null,
  };
}

/**
 * The shared look library for the editor: every look on any listing, with how many listed models (sold and unsold)
 * have it. Service role; call only after the admin check.
 */
export async function loadLookLibrary(): Promise<LookLibrary> {
  const { data } = await adminClient().from("marketplace_listings").select("status, public_profile").limit(5000);
  const rows = (data ?? []) as { status: string; public_profile: { looks?: unknown } | null }[];
  return buildLibrary(rows.map((r) => ({ status: r.status, looks: readLooks(r.public_profile?.looks) })));
}

/** A listing waiting on the admin: never published (a draft), or live with saved edits not published yet. */
export interface DraftCard {
  id: string;
  name: string;
  priceCents: number;
  cover: string | null;
  kind: "draft" | "changes";
  savedAt: string | null;
  editHref: string;
}

/** Every draft and every live listing with unpublished edits, newest change first. Service role: admins only. */
export async function listDraftListings(): Promise<DraftCard[]> {
  const db = adminClient();
  const read = (cols: string) => db.from("marketplace_listings").select(cols).neq("status", "sold").order("updated_at", { ascending: false }).limit(200);
  let { data, error } = await read("id, name, price_cents, status, updated_at, source_character_id, draft");
  if (error) ({ data, error } = await read("id, name, price_cents, status, updated_at, source_character_id"));
  type Row = { id: string; name: string; price_cents: number; status: string; updated_at: string | null; source_character_id: string | null; draft?: { name?: string; savedAt?: string } | null };
  const rows = ((data ?? []) as unknown as Row[]).filter((r) => r.status === "draft" || (r.draft && typeof r.draft.savedAt === "string"));
  if (!rows.length) return [];
  const { data: imgs } = await db.from("listing_images").select("listing_id, storage_path, sort_order").in("listing_id", rows.map((r) => r.id)).order("sort_order");
  const first = new Map<string, string>();
  for (const i of imgs ?? []) if (!first.has(i.listing_id)) first.set(i.listing_id, i.storage_path);
  const { data: signed } = first.size ? await db.storage.from("marketplace-previews").createSignedUrls([...first.values()], 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const cards = rows.map((r): DraftCard => {
    const changes = r.status !== "draft";
    const path = first.get(r.id);
    return {
      id: r.id,
      name: (changes && r.draft?.name) || r.name,
      priceCents: r.price_cents,
      cover: path ? (url.get(path) ?? null) : null,
      kind: changes ? "changes" : "draft",
      savedAt: changes ? (r.draft?.savedAt ?? null) : r.updated_at,
      editHref: r.source_character_id ? `/characters/${r.source_character_id}?list=1#marketplace` : "/characters",
    };
  });
  return cards.sort((a, b) => new Date(b.savedAt ?? 0).getTime() - new Date(a.savedAt ?? 0).getTime());
}

/** One row of the marketplace "Edit prices" pop-up. */
export interface PriceRow {
  id: string;
  name: string;
  status: ListingStatus;
  priceCents: number;
  /** Her own compare price as shoppers see it, or null when she uses the default ($197). */
  compareCents: number | null;
  /** Her first preview picture, or null. */
  cover: string | null;
  /** Views and likes her page shows: real ones plus any the admin set (the numbers rank uses). */
  views: number;
  likes: number;
  /** True while someone's checkout hold is still running (they keep the price they saw). */
  holdActive: boolean;
}

const STATUS_ORDER: Record<string, number> = { available: 0, reserved: 0, draft: 1, delisted: 2 };

/** Every unsold listing for the "Edit prices" pop-up: live first, then drafts, then delisted. Service role: admins only. */
export async function listPriceRows(): Promise<PriceRow[]> {
  const db = adminClient();
  const { data, error } = await db
    .from("marketplace_listings")
    .select("id, name, price_cents, status, reserved_until, public_profile, created_at")
    .neq("status", "sold")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  type Row = { id: string; name: string; price_cents: number; status: ListingStatus; reserved_until: string | null; public_profile: { compareCents?: unknown } | null };
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [{ data: imgs }, stats] = await Promise.all([
    db.from("listing_images").select("listing_id, storage_path, sort_order").in("listing_id", ids).order("sort_order"),
    getListingStats(ids),
  ]);
  // listing_stats only covers listings on show; work out drafts' and delisted ones' counts the same way.
  const hidden = rows.filter((r) => !(r.status === "available" || (r.status === "reserved" && !!r.reserved_until && new Date(r.reserved_until).getTime() <= Date.now()))).map((r) => r.id);
  Object.assign(stats, await hiddenCounts(hidden));
  const first = new Map<string, string>();
  for (const i of (imgs ?? []) as { listing_id: string; storage_path: string }[]) if (!first.has(i.listing_id)) first.set(i.listing_id, i.storage_path);
  const { data: signed } = first.size ? await db.storage.from("marketplace-previews").createSignedUrls([...first.values()], 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const out = rows.map((r): PriceRow => {
    const c = r.public_profile?.compareCents;
    const path = first.get(r.id);
    return {
      id: r.id,
      name: r.name,
      status: r.status,
      priceCents: r.price_cents,
      compareCents: typeof c === "number" && c > 0 ? c : null,
      cover: path ? (url.get(path) ?? null) : null,
      views: stats[r.id]?.views ?? 0,
      likes: stats[r.id]?.likes ?? 0,
      holdActive: r.status === "reserved" && !!r.reserved_until && new Date(r.reserved_until).getTime() > Date.now(),
    };
  });
  return out.sort((a, b) => (STATUS_ORDER[a.status] ?? 3) - (STATUS_ORDER[b.status] ?? 3));
}

/**
 * Views and likes for listings that aren't on show (drafts, delisted), counted like listing_stats: at most 5 views per
 * person, every heart press, plus the admin's adjustment, never below 0. Zeros if anything fails.
 */
async function hiddenCounts(ids: string[]): Promise<Record<string, { views: number; likes: number; rank: null }>> {
  const out: Record<string, { views: number; likes: number; rank: null }> = Object.fromEntries(ids.map((id) => [id, { views: 0, likes: 0, rank: null }]));
  if (!ids.length) return out;
  try {
    const db = adminClient();
    const PAGE = 1000;
    const perViewer = new Map<string, number>();
    for (let from = 0; from < 50 * PAGE; from += PAGE) {
      const { data, error } = await db.from("listing_views").select("listing_id, viewer").in("listing_id", ids).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const v of (data ?? []) as { listing_id: string; viewer: string }[]) {
        const k = `${v.listing_id}|${v.viewer}`;
        perViewer.set(k, (perViewer.get(k) ?? 0) + 1);
      }
      if ((data ?? []).length < PAGE) break;
    }
    const real: Record<string, { views: number; likes: number }> = Object.fromEntries(ids.map((id) => [id, { views: 0, likes: 0 }]));
    for (const [k, n] of perViewer) real[k.split("|")[0]].views += Math.min(n, 5);
    const [{ data: likes }, { data: adjust }] = await Promise.all([
      db.from("listing_likes").select("listing_id, presses").in("listing_id", ids),
      db.from("listing_stat_adjust").select("listing_id, views, likes").in("listing_id", ids),
    ]);
    for (const l of (likes ?? []) as { listing_id: string; presses?: number | null }[]) real[l.listing_id].likes += l.presses ?? 1;
    const adj = new Map(((adjust ?? []) as { listing_id: string; views: number; likes: number }[]).map((a) => [a.listing_id, a]));
    for (const id of ids) {
      const a = adj.get(id);
      out[id] = { views: Math.max(0, real[id].views + (a?.views ?? 0)), likes: Math.max(0, real[id].likes + (a?.likes ?? 0)), rank: null };
    }
  } catch (e) {
    console.warn("[marketplace] hidden listing counts unavailable", e instanceof Error ? e.message : e);
  }
  return out;
}
