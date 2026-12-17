"use server";

import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { z } from "zod";
import { adminClient } from "@/lib/supabase/admin";
import { MEDIA_BUCKET } from "@/lib/images";
import { MAX_REFERENCE_PHOTOS } from "@/lib/reference-limits";
import { pitchGrid } from "@/lib/marketplace/pitch-grid";
import { makePreview } from "@/lib/marketplace/watermark";
import {
  DEFAULT_PRICE_CENTS,
  MAX_PREVIEWS,
  MAX_PREVIEW_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
  PREVIEW_SOURCES,
  previewFileName,
  previewSourceOf,
  type PreviewSource,
  VIDEO_TYPES,
  detailsSchema,
  isVideoType,
} from "@/lib/marketplace/listing-input";
import { VIDEO_BUCKET, videoPathsFor } from "@/lib/marketplace/video";
import { AVATAR_SOURCES, avatarPath, avatarsFor, saveAvatar, type AvatarSource } from "@/lib/marketplace/avatar";
import { ActionError, firstIssue, friendly, parseId, run, type Result } from "@/lib/marketplace/admin-guard";
import { getUserTextClient } from "@/lib/ai/text-client";
import { askJson } from "@/lib/ai/json";
import { listingPitchPrompt, parseListingPitch } from "@/lib/ai/prompts/listing-pitch";
import { fullName, type CharacterProfile } from "@/lib/characters";
import { holdIsLive, loadListing, mustNotBeSold, revalidateListing as revalidate, savePrice, syncListingSlug, type ListingRow } from "@/lib/marketplace/listing-core";

/**
 * The admin "List on marketplace" actions. Listing columns like profile_snapshot and full_assets are hidden from every
 * API user (even admins), so these use the service-role client, but only AFTER requireAdmin() has checked, on the
 * server, that the caller is an admin. Hiding the buttons is never the protection.
 */

const PREVIEW_BUCKET = "marketplace-previews";
const ASSET_BUCKET = "marketplace-assets";

interface SourceCharacter {
  id: string;
  name: string;
  always_keep: string | null;
  height: string | null;
  weight: string | null;
  lore: string | null;
  profile: unknown;
  profile_photo_path: string | null;
  face_sheet_path: string | null;
  body_sheet_path: string | null;
  reference_paths: string[] | null;
}
const CHARACTER_COLUMNS = "id, name, always_keep, height, weight, lore, profile, profile_photo_path, face_sheet_path, body_sheet_path, reference_paths";

/** The character must exist and belong to this admin. */
async function loadOwnCharacter(characterId: string, adminId: string): Promise<SourceCharacter> {
  const { data } = await adminClient().from("characters").select(CHARACTER_COLUMNS).eq("id", characterId).eq("user_id", adminId).maybeSingle();
  if (!data) throw new ActionError("That character couldn't be found.");
  return data as SourceCharacter;
}

/**
 * "Fill from her profile": the AI reviews selected previews and her profile, then
 * writes an "AI ..." niche tagline and a bio of at most 50 characters. Nothing is saved; the editor fills the fields.
 */
export async function suggestListingCopy(listingId: string): Promise<Result<{ tagline: string; bio: string }>> {
  return run(async (adminId) => {
    const listing = await loadListing(parseId(listingId));
    mustNotBeSold(listing);
    const c = await loadOwnCharacter(listing.source_character_id, adminId);
    const db = adminClient();
    const { data, error } = await db.from("listing_images").select("storage_path")
      .eq("listing_id", listing.id).order("sort_order").limit(MAX_PREVIEWS);
    if (error) throw new ActionError("Couldn't load her listing photos. Try again.");
    const photos = await Promise.all(((data ?? []) as { storage_path: string }[]).map(async (row) => {
      const { data: file } = await db.storage.from(PREVIEW_BUCKET).download(row.storage_path);
      if (!file) throw new ActionError("Couldn't read a listing photo. Try again.");
      return Buffer.from(await file.arrayBuffer());
    }));
    const p = (c.profile ?? {}) as CharacterProfile;
    const header = p.identity_line || [p.face, p.hair, p.body].filter(Boolean).join(" ");
    if (!photos.length && !header.trim()) throw new ActionError("Her profile is empty. Build it on this page first.");
    const { client, imageMaxEdge } = await getUserTextClient(db, adminId, photos.length ? "vision" : "llm", "listing");
    const images = photos.length ? [await pitchGrid(photos, imageMaxEdge)] : undefined;
    const prompt = listingPitchPrompt({ name: c.name, header, lore: c.lore, photoCount: photos.length });
    const pitch = parseListingPitch(await askJson(client, { prompt, images }).catch(() => null));
    if (!pitch.tagline && !pitch.bio) throw new ActionError("Couldn't write a tagline and bio this time. Try again.");
    return pitch;
  }, "listing-pitch");
}

/** Opens this character's listing, or starts a draft. One live listing per character; a sold character is never listed again. */
export async function getOrCreateDraft(characterId: string): Promise<Result<{ listingId: string }>> {
  return run(async (adminId) => {
    const id = parseId(characterId);
    const c = await loadOwnCharacter(id, adminId);
    const db = adminClient();
    const { data: sold } = await db.from("marketplace_listings").select("id").eq("source_character_id", id).eq("status", "sold").limit(1);
    if (sold?.length) throw new ActionError("This persona is already sold.");
    const { data: existing } = await db
      .from("marketplace_listings")
      .select("id")
      .eq("source_character_id", id)
      .in("status", ["draft", "available", "reserved", "delisted"])
      .order("created_at", { ascending: false })
      .limit(1);
    if (existing?.length) return { listingId: (existing[0] as { id: string }).id };
    // Her full name (first + last) names the listing, so her address becomes firstname-lastname.
    // Read on its own: before migration 0044 there's no last_name column and the first name is used.
    const { data: lastRow } = await db.from("characters").select("last_name").eq("id", id).maybeSingle();
    const name = fullName({ name: c.name, last_name: (lastRow as { last_name?: string | null } | null)?.last_name }).slice(0, 80);
    const { data, error } = await db
      .from("marketplace_listings")
      .insert({ source_character_id: id, name, price_cents: DEFAULT_PRICE_CENTS, status: "draft" })
      .select("id")
      .single();
    if (error || !data) throw new ActionError("Couldn't start the listing. Try again.");
    revalidate(id);
    return { listingId: (data as { id: string }).id };
  });
}

/**
 * Saves the name, price and the public profile. A listing that isn't on show yet (a draft) is saved straight away.
 * One that is on show keeps what shoppers see: the edits are kept as its draft until Update listing publishes them
 * (`draft: true` in the result). Before migration 0044 there is nowhere to keep a draft, so they go live as before.
 */
export async function updateListingDetails(
  listingId: string,
  details: { name: string; priceCents: number; publicProfile: { tagline: string; bio: string; tags: string[]; looks?: Record<string, string>; compareCents?: number | null } },
): Promise<Result<{ draft: boolean }>> {
  return run(async () => {
    const id = parseId(listingId);
    const parsed = detailsSchema.safeParse(details);
    if (!parsed.success) throw new ActionError(firstIssue(parsed.error));
    const l = await loadListing(id);
    mustNotBeSold(l);
    if (l.status !== "draft") {
      const draft = { name: parsed.data.name, publicProfile: parsed.data.publicProfile, savedAt: new Date().toISOString() };
      const { error } = await adminClient().from("marketplace_listings").update({ draft }).eq("id", id);
      if (!error) {
        revalidate(l.source_character_id);
        return { draft: true };
      }
    }
    const { error } = await adminClient()
      .from("marketplace_listings")
      .update({ name: parsed.data.name, price_cents: parsed.data.priceCents, public_profile: parsed.data.publicProfile })
      .eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    // A live listing's address follows her name (the old address redirects). Drafts get one when published.
    if (l.status !== "draft") await syncListingSlug(id, parsed.data.name);
    revalidate(l.source_character_id);
    return { draft: false };
  });
}

/** Throws away a live listing's unpublished edits; shoppers never saw them. */
export async function discardListingChanges(listingId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    mustNotBeSold(l);
    const { error } = await adminClient().from("marketplace_listings").update({ draft: null }).eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    revalidate(l.source_character_id);
    return {};
  });
}

/** A live listing's saved but unpublished edits, or null (also before migration 0044). */
async function pendingDraft(listingId: string): Promise<{ name: string; publicProfile: unknown } | null> {
  const { data, error } = await adminClient().from("marketplace_listings").select("draft").eq("id", listingId).maybeSingle();
  if (error || !data) return null;
  const d = (data as { draft?: { name?: unknown; publicProfile?: unknown } | null }).draft;
  if (!d || typeof d.name !== "string") return null;
  const parsed = detailsSchema.pick({ name: true, publicProfile: true }).safeParse(d);
  return parsed.success ? parsed.data : null;
}

/** Saves just the price. Someone mid-checkout keeps the price they saw (the database holds it for them). */
export async function updateListingPrice(listingId: string, priceCents: number): Promise<Result> {
  return run(async () => {
    await savePrice(listingId, priceCents);
    return {};
  });
}

/** Watermarks a picture, stores it and adds it to the listing. */
async function addPreview(l: ListingRow, bytes: Buffer, source: PreviewSource | null = null): Promise<{ imageId: string; url: string }> {
  mustNotBeSold(l);
  const db = adminClient();
  const { data: rows } = await db.from("listing_images").select("sort_order").eq("listing_id", l.id);
  const existing = (rows ?? []) as { sort_order: number }[];
  if (existing.length >= MAX_PREVIEWS) throw new ActionError(`A listing can have up to ${MAX_PREVIEWS} preview pictures.`);
  let preview;
  try {
    preview = await makePreview(bytes);
  } catch {
    throw new ActionError("That image couldn't be used. Use a JPEG, PNG or WebP picture.");
  }
  const path = `${l.id}/${previewFileName(source, randomUUID())}`;
  const { error: upErr } = await db.storage.from(PREVIEW_BUCKET).upload(path, preview.data, { contentType: "image/jpeg" });
  if (upErr) throw new ActionError("Couldn't upload the preview. Try again.");
  const sortOrder = existing.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
  const { data, error } = await db.from("listing_images").insert({ listing_id: l.id, storage_path: path, sort_order: sortOrder }).select("id").single();
  if (error || !data) {
    await db.storage.from(PREVIEW_BUCKET).remove([path]);
    throw new ActionError("Couldn't save the preview. Try again.");
  }
  // No page revalidation: these pages are rendered fresh on every visit, and revalidating made each add re-send the
  // whole character page (slow, and every preview reloaded). The editor shows the new picture from this link.
  const { data: signed } = await db.storage.from(PREVIEW_BUCKET).createSignedUrl(path, 3600);
  return { imageId: (data as { id: string }).id, url: signed?.signedUrl ?? "" };
}

const sourceSchema = z.enum(PREVIEW_SOURCES);

/** Adds one of the character's own pictures as a (watermarked, shrunk) preview. */
export async function addPreviewFromCharacter(listingId: string, which: string): Promise<Result<{ imageId: string; url: string }>> {
  return run(async (adminId) => {
    const id = parseId(listingId);
    const src = sourceSchema.safeParse(which);
    if (!src.success) throw new ActionError("Pick one of her pictures.");
    const l = await loadListing(id);
    const c = await loadOwnCharacter(l.source_character_id, adminId);
    const w = src.data;
    const { data: shown } = await adminClient().from("listing_images").select("storage_path").eq("listing_id", l.id);
    if (((shown ?? []) as { storage_path: string }[]).some((r) => previewSourceOf(r.storage_path) === w)) {
      throw new ActionError("That picture is already on her listing.");
    }
    const path = w.startsWith("reference:")
      ? (c.reference_paths ?? [])[Number(w.split(":")[1])]
      : w === "profile_photo" ? c.profile_photo_path : w === "face_sheet" ? c.face_sheet_path : c.body_sheet_path;
    if (!path) throw new ActionError("She doesn't have that picture yet.");
    const { data, error } = await adminClient().storage.from(MEDIA_BUCKET).download(path);
    if (error || !data) throw new ActionError("Couldn't read that picture. Try again.");
    return addPreview(l, Buffer.from(await data.arrayBuffer()), w);
  });
}

/** Adds an uploaded picture as a (watermarked, shrunk) preview. */
export async function addPreviewUpload(listingId: string, formData: FormData): Promise<Result<{ imageId: string; url: string }>> {
  return run(async () => {
    const id = parseId(listingId);
    const file = formData.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a picture to upload.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ActionError("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX_PREVIEW_UPLOAD_BYTES) throw new ActionError("That image is over 15 MB.");
    const l = await loadListing(id);
    return addPreview(l, Buffer.from(await file.arrayBuffer()));
  });
}

export async function removePreview(imageId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(imageId);
    const db = adminClient();
    const { data: img } = await db.from("listing_images").select("id, listing_id, storage_path").eq("id", id).maybeSingle();
    if (!img) throw new ActionError("That picture was already removed.");
    const row = img as { id: string; listing_id: string; storage_path: string };
    const l = await loadListing(row.listing_id);
    mustNotBeSold(l);
    const { error } = await db.from("listing_images").delete().eq("id", id);
    if (error) throw new ActionError("Couldn't remove that picture. Try again.");
    // The row is the source of truth; a leftover file is harmless.
    await db.storage.from(PREVIEW_BUCKET).remove([row.storage_path]);
    // No page revalidation (see addPreview): the editor already took the picture away.
    return {};
  });
}

/** Saves a new picture order. The list must be exactly this listing's pictures. */
export async function reorderPreviews(listingId: string, orderedImageIds: string[]): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const ids = z.array(z.string().uuid()).max(MAX_PREVIEWS).safeParse(orderedImageIds);
    if (!ids.success) throw new ActionError("Couldn't read the new order.");
    const l = await loadListing(id);
    mustNotBeSold(l);
    const db = adminClient();
    const { data } = await db.from("listing_images").select("id").eq("listing_id", id);
    const own = new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
    const given = new Set(ids.data);
    if (given.size !== ids.data.length || given.size !== own.size || ids.data.some((x) => !own.has(x))) {
      throw new ActionError("The pictures changed. Refresh the page and try again.");
    }
    for (const [i, imageId] of ids.data.entries()) {
      const { error } = await db.from("listing_images").update({ sort_order: i }).eq("id", imageId).eq("listing_id", id);
      if (error) throw new ActionError("Couldn't save the new order. Try again.");
    }
    // No page revalidation (see addPreview): the editor already shows the new order.
    return {};
  });
}

/**
 * Puts the persona on the marketplace. This is the moment the private snapshot is taken: the character's full-size
 * files are copied into the locked-down assets bucket and the profile text is frozen, so later edits to the character
 * never change what a buyer receives. Publishing again (Update listing) takes a fresh snapshot.
 */
export async function publishListing(listingId: string): Promise<Result<{ slug: string | null }>> {
  return run(async (adminId) => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    mustNotBeSold(l);
    if (holdIsLive(l)) {
      throw new ActionError("Someone is checking out with this persona right now. Try again in a few minutes.");
    }
    const c = await loadOwnCharacter(l.source_character_id, adminId);
    // Saved edits that weren't published yet go live with this update.
    const draft = await pendingDraft(id);
    if (draft) l.name = draft.name;
    if (!l.name.trim()) throw new ActionError("Give her a name first.");
    if (!(l.price_cents >= 50)) throw new ActionError("Set a price first.");
    const refs = (c.reference_paths ?? []).filter(Boolean);
    if (!c.face_sheet_path && !c.body_sheet_path && !refs.length) {
      throw new ActionError("Add a face sheet, body sheet or reference photo to this character before listing her.");
    }
    const db = adminClient();
    const { data: imgs } = await db.from("listing_images").select("id").eq("listing_id", id).limit(1);
    if (!imgs?.length) throw new ActionError("Add at least one preview picture first.");

    // Copy each file across buckets. Any older copy is removed first so a re-publish always holds the current picture.
    const copy = async (from: string | null, kind: string): Promise<string | null> => {
      if (!from) return null;
      const to = `${id}/${kind}${extname(from) || ".jpg"}`;
      await db.storage.from(ASSET_BUCKET).remove([to]);
      const { error } = await db.storage.from(MEDIA_BUCKET).copy(from, to, { destinationBucket: ASSET_BUCKET });
      if (error && !/already exists|duplicate/i.test(error.message)) throw new ActionError("Couldn't copy her full-size pictures. Try again.");
      return to;
    };
    const fullAssets = {
      face_sheet: await copy(c.face_sheet_path, "face_sheet"),
      body_sheet: await copy(c.body_sheet_path, "body_sheet"),
      profile_photo: await copy(c.profile_photo_path, "profile_photo"),
      references: (await Promise.all(refs.slice(0, MAX_REFERENCE_PHOTOS).map((p, i) => copy(p, `reference_${i}`)))).filter((p): p is string => !!p),
    };
    const snapshot = { lore: c.lore, always_keep: c.always_keep, height: c.height, weight: c.weight, profile: c.profile ?? {} };
    const { error } = await db
      .from("marketplace_listings")
      .update({ full_assets: fullAssets, profile_snapshot: snapshot, status: "available", ...(draft ? { name: draft.name, public_profile: draft.publicProfile, draft: null } : {}) })
      .eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    // Her profile photo for the round pictures: her character's, unless one was already picked or uploaded.
    if (c.profile_photo_path && !(await avatarsFor([id])).has(id)) await avatarFromCharacter(id, c.profile_photo_path).catch(() => {});
    const slug = await syncListingSlug(id, l.name);
    revalidate(l.source_character_id);
    return { slug };
  });
}

/** Said when the video column or bucket isn't there yet. */
const VIDEO_MIGRATION = "Preview videos need database migration 0040 to be run first.";

/** The listing's current video path. Throws the migration message when the column doesn't exist yet. */
async function currentVideoPath(listingId: string): Promise<string | null> {
  const { data, error } = await adminClient().from("marketplace_listings").select("preview_video_path").eq("id", listingId).maybeSingle();
  if (error) throw new ActionError(VIDEO_MIGRATION);
  return (data as { preview_video_path?: string | null } | null)?.preview_video_path ?? null;
}

/**
 * Step 1 of adding her preview video: a one-time link the browser uploads the file to directly (a video is too big to
 * pass through the server). Nothing changes on the listing until setPreviewVideo.
 */
export async function requestPreviewVideoUpload(listingId: string, type: string, size: number): Promise<Result<{ path: string; token: string }>> {
  return run(async () => {
    const id = parseId(listingId);
    if (!isVideoType(type)) throw new ActionError("Use an MP4, WebM or MOV video.");
    if (!(size > 0) || size > MAX_VIDEO_BYTES) throw new ActionError("That video is over 50 MB.");
    const l = await loadListing(id);
    mustNotBeSold(l);
    await currentVideoPath(id);
    const path = `${id}/${randomUUID()}.${VIDEO_TYPES[type]}`;
    const { data, error } = await adminClient().storage.from(VIDEO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw new ActionError(/bucket/i.test(error?.message ?? "") ? VIDEO_MIGRATION : "Couldn't start the upload. Try again.");
    return { path, token: data.token };
  });
}

/** Step 2: puts the uploaded video on the listing (replacing any earlier one) and returns a link to show it. */
export async function setPreviewVideo(listingId: string, path: string): Promise<Result<{ url: string }>> {
  return run(async () => {
    const id = parseId(listingId);
    const ends = Object.values(VIDEO_TYPES).join("|");
    if (typeof path !== "string" || !new RegExp(`^${id}/[0-9a-f-]{36}\\.(${ends})$`).test(path)) throw new ActionError("That video couldn't be found. Upload it again.");
    const l = await loadListing(id);
    mustNotBeSold(l);
    const old = await currentVideoPath(id);
    const db = adminClient();
    // Signing fails for a file that isn't there, so this also checks the upload finished.
    const { data: signed } = await db.storage.from(VIDEO_BUCKET).createSignedUrl(path, 3600);
    if (!signed?.signedUrl) throw new ActionError("That video couldn't be found. Upload it again.");
    const { error } = await db.from("marketplace_listings").update({ preview_video_path: path }).eq("id", id);
    if (error) {
      await db.storage.from(VIDEO_BUCKET).remove([path]);
      throw new ActionError(friendly(error.message));
    }
    if (old && old !== path) await db.storage.from(VIDEO_BUCKET).remove([old]);
    revalidate(l.source_character_id);
    return { url: signed.signedUrl };
  });
}

export async function setPreviewVideoSpeed(listingId: string, speed: number): Promise<Result> {
  return run(async (adminId) => {
    const id = parseId(listingId);
    if (!Number.isFinite(speed) || speed < 1 || speed > 3) throw new ActionError("Choose a supported playback speed.");
    const listing = await loadListing(id);
    mustNotBeSold(listing);
    await loadOwnCharacter(listing.source_character_id, adminId);
    const path = await currentVideoPath(id);
    if (!path) throw new ActionError("Add a preview video first.");
    const { data, error } = await adminClient().from("marketplace_listings")
      .update({ preview_video_speed: speed })
      .eq("id", id).eq("source_character_id", listing.source_character_id)
      .eq("preview_video_path", path).eq("status", listing.status)
      .select("id").maybeSingle();
    if (error || !data) throw new ActionError("Couldn't save playback speed. Refresh and try again.");
    revalidate(listing.source_character_id);
    return {};
  });
}

/** Takes the video off the listing and deletes the file. Her page goes back to pictures only. */
export async function removePreviewVideo(listingId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    mustNotBeSold(l);
    const old = await currentVideoPath(id);
    if (!old) return {};
    const db = adminClient();
    const { error } = await db.from("marketplace_listings").update({ preview_video_path: null }).eq("id", id);
    if (error) throw new ActionError(friendly(error.message));
    await db.storage.from(VIDEO_BUCKET).remove([old]);
    revalidate(l.source_character_id);
    return {};
  });
}

/** Throws a draft away: the listing and its preview pictures go, and she is just a regular character again. Only a draft that was never published. */
export async function discardDraft(listingId: string): Promise<Result> {
  return run(async () => {
    const id = parseId(listingId);
    const db = adminClient();
    const l = await loadListing(id);
    if (l.status !== "draft") throw new ActionError("Only a draft that was never published can be discarded. Use Delist for a live listing.");
    const { data: imgs } = await db.from("listing_images").select("storage_path").eq("listing_id", id);
    await db.from("listing_images").delete().eq("listing_id", id);
    const paths = (imgs ?? []).map((r: { storage_path: string }) => r.storage_path);
    if (paths.length) await db.storage.from(PREVIEW_BUCKET).remove(paths);
    const video = (await videoPathsFor([id])).get(id);
    if (video) await db.storage.from(VIDEO_BUCKET).remove([video]);
    await db.storage.from(PREVIEW_BUCKET).remove(AVATAR_SOURCES.map((s) => avatarPath(id, s)));
    const { error } = await db.from("marketplace_listings").delete().eq("id", id).eq("status", "draft");
    if (error) throw new ActionError("Couldn't discard the draft. Try again.");
    revalidate(l.source_character_id);
    return {};
  });
}

/** Her character's profile photo, made into the listing's round profile photo. */
async function avatarFromCharacter(listingId: string, profilePhotoPath: string): Promise<void> {
  const { data, error } = await adminClient().storage.from(MEDIA_BUCKET).download(profilePhotoPath);
  if (error || !data) throw new ActionError("Couldn't read her profile photo. Try again.");
  await saveAvatar(listingId, "character", Buffer.from(await data.arrayBuffer()));
}

/** Uses her character's profile photo as the listing's round profile photo (the marketplace bubbles, her card, the homepage). */
export async function pickCharacterAvatar(listingId: string): Promise<Result<{ url: string; source: AvatarSource }>> {
  return run(async (adminId) => {
    const id = parseId(listingId);
    const l = await loadListing(id);
    mustNotBeSold(l);
    const c = await loadOwnCharacter(l.source_character_id, adminId);
    if (!c.profile_photo_path) throw new ActionError("Her character doesn't have a profile photo yet. Upload one instead.");
    await avatarFromCharacter(id, c.profile_photo_path);
    return avatarResult(id, l.source_character_id);
  });
}

/** Saves an uploaded (already cropped) picture as the listing's round profile photo. `source` "character" keeps a re-cropped character photo marked as hers. */
export async function uploadListingAvatar(listingId: string, formData: FormData): Promise<Result<{ url: string; source: AvatarSource }>> {
  return run(async () => {
    const id = parseId(listingId);
    const file = formData.get("file");
    if (!(file instanceof File)) throw new ActionError("Choose a picture to upload.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ActionError("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX_PREVIEW_UPLOAD_BYTES) throw new ActionError("That image is over 15 MB.");
    // "character": her character's photo, re-cropped in the editor (it stays marked as hers).
    const source: AvatarSource = formData.get("source") === "character" ? "character" : "upload";
    const l = await loadListing(id);
    mustNotBeSold(l);
    await saveAvatar(id, source, Buffer.from(await file.arrayBuffer())).catch(() => {
      throw new ActionError("Couldn't save that picture. Try again.");
    });
    return avatarResult(id, l.source_character_id);
  });
}

async function avatarResult(listingId: string, characterId: string): Promise<{ url: string; source: AvatarSource }> {
  const a = (await avatarsFor([listingId])).get(listingId);
  if (!a) throw new ActionError("Couldn't save her profile photo. Try again.");
  revalidate(characterId);
  return a;
}

const countSchema = z.number().int().min(0).max(100_000_000);

/** The views and likes her page shows now (admins, for the editor's fields). Zeros before she is ever public. */
export async function getListingCounts(listingId: string): Promise<Result<{ views: number; likes: number }>> {
  return run(async () => {
    const id = parseId(listingId);
    const { data } = await adminClient().rpc("listing_stats", { p_listings: [id] });
    const row = ((data ?? []) as { views: number; likes: number }[])[0];
    return { views: row?.views ?? 0, likes: row?.likes ?? 0 };
  });
}

/** Sets the views and likes her page shows (goes live at once). New real views and hearts keep adding on top. */
export async function setListingCounts(listingId: string, views: number, likes: number): Promise<Result<{ views: number; likes: number }>> {
  return run(async () => {
    const id = parseId(listingId);
    if (!countSchema.safeParse(views).success || !countSchema.safeParse(likes).success) throw new ActionError("Enter whole numbers, 0 or more.");
    const { error } = await adminClient().rpc("set_listing_counts", { p_listing: id, p_views: views, p_likes: likes });
    if (error) {
      if (/set_listing_counts|PGRST202/.test(`${error.code} ${error.message}`)) throw new ActionError("Run migration 0046 first.");
      throw error;
    }
    return { views, likes };
  });
}

