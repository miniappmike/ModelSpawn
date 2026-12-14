import "server-only";
import sharp from "sharp";
import { ALLOWED_FORMATS } from "@/lib/images";
import { adminClient } from "@/lib/supabase/admin";

/**
 * A listing's profile photo: the small round picture on the marketplace bubbles, her card's header and the homepage's
 * View Models faces. It is either her character's profile photo or one the owner uploaded (cropped in the editor).
 *
 * No database column: the file's name says where it came from, at one of two fixed paths in the previews bucket, and
 * only one of them exists at a time. Without either, the circles show her cover picture as before.
 */
export const AVATAR_BUCKET = "marketplace-previews";
export type AvatarSource = "character" | "upload";
export const AVATAR_SOURCES: readonly AvatarSource[] = ["character", "upload"];
export const avatarPath = (listingId: string, source: AvatarSource) => `${listingId}/avatar-${source}.jpg`;
/** Side of the saved square. Plenty for a circle a few dozen pixels wide on a sharp screen. */
export const AVATAR_SIZE = 320;

/** Any picture into a small square JPEG: orientation applied, metadata dropped, cropped to the middle (or the face). */
export async function makeAvatar(input: Buffer): Promise<Buffer> {
  const meta = await sharp(input).metadata();
  if (!meta.format || !(ALLOWED_FORMATS as readonly string[]).includes(meta.format)) throw new Error("Unsupported image type. Use JPEG, PNG or WebP.");
  return sharp(input)
    .rotate()
    .resize({ width: AVATAR_SIZE, height: AVATAR_SIZE, fit: "cover", position: sharp.strategy.attention })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
}

/** Saves a listing's profile photo from `source`, removing the other kind. */
export async function saveAvatar(listingId: string, source: AvatarSource, image: Buffer): Promise<void> {
  const db = adminClient().storage.from(AVATAR_BUCKET);
  const data = await makeAvatar(image);
  const { error } = await db.upload(avatarPath(listingId, source), data, { contentType: "image/jpeg", upsert: true, cacheControl: "60" });
  if (error) throw new Error(error.message);
  const other = source === "character" ? "upload" : "character";
  await db.remove([avatarPath(listingId, other)]);
}

/**
 * Signed links to these listings' profile photos (only the ones that have one), and where each came from. Call only for
 * listings the caller may see: the service role signs, but only paths built from ids that already came back.
 */
export async function avatarsFor(ids: string[], seconds = 3600): Promise<Map<string, { url: string; source: AvatarSource }>> {
  const out = new Map<string, { url: string; source: AvatarSource }>();
  if (!ids.length) return out;
  try {
    const paths = ids.flatMap((id) => AVATAR_SOURCES.map((s) => avatarPath(id, s)));
    const { data } = await adminClient().storage.from(AVATAR_BUCKET).createSignedUrls(paths, seconds);
    for (const s of data ?? []) {
      if (!s.path || !s.signedUrl || s.error) continue;
      const m = /^([^/]+)\/avatar-(character|upload)\.jpg$/.exec(s.path);
      if (m && !out.has(m[1])) out.set(m[1], { url: s.signedUrl, source: m[2] as AvatarSource });
    }
  } catch {
    // No profile photos: the circles fall back to her cover.
  }
  return out;
}
