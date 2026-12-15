import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { thumbPathFor } from "@/lib/thumb-path";

export const GENERATIONS_BUCKET_NAME = "generations";

// A finished image is saved full size (often a 2 to 4 MB PNG) and, beside it, a small WebP copy for grids
// (thumbPathFor). Grids (Library, dashboard, a character's latest images) show the small copy; the full-screen viewer,
// Download and Copy use the full one. Images saved before thumbnails existed have none and grids show the full file.
export { thumbPathFor };

/** Wide enough for the biggest grid tile on a 2x screen. */
export const THUMB_WIDTH = 720;

/** The small grid copy of a finished image, or null if it can't be made (the grid then uses the full image). */
export async function makeThumb(bytes: Uint8Array | Buffer): Promise<Buffer | null> {
  try {
    const sharp = (await import("sharp")).default;
    return await sharp(bytes).rotate().resize({ width: THUMB_WIDTH, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch {
    return null;
  }
}

/** Saves the grid copy next to the full image. Never throws: a missing copy only means the grid loads the full one. */
export async function storeThumb(db: SupabaseClient, outputPath: string, bytes: Uint8Array | Buffer): Promise<void> {
  try {
    const thumb = await makeThumb(bytes);
    if (!thumb) return;
    await db.storage.from(GENERATIONS_BUCKET_NAME).upload(thumbPathFor(outputPath), thumb, { contentType: "image/webp", upsert: true });
  } catch {
    // Best effort.
  }
}

/** Seconds a link to an image may live: never past the image's own expiry, at least a minute, at most an hour. */
export function linkSeconds(expiresAt: string, now = Date.now()): number {
  return Math.max(60, Math.min(3600, Math.floor((new Date(expiresAt).getTime() - now) / 1000)));
}

export interface GenerationLinks {
  view: string;
  save: string;
  /** The small grid copy, when one was saved. */
  thumb: string | null;
}

/**
 * View, download and grid links for many finished images in as few storage calls as possible: one call per distinct
 * link lifetime (almost always one call), instead of two calls per image. A download link is the view link with
 * `&download=` added, which is exactly what Supabase's own `{ download: true }` option does. Grid copies that don't
 * exist come back unsigned and are left out.
 */
export async function signGenerationLinks(
  supabase: SupabaseClient,
  rows: { output_path: string | null; expires_at: string | null }[],
): Promise<Map<string, GenerationLinks>> {
  const out = new Map<string, GenerationLinks>();
  const byTtl = new Map<number, string[]>();
  for (const r of rows) {
    if (!r.output_path || !r.expires_at) continue;
    const ttl = linkSeconds(r.expires_at);
    const list = byTtl.get(ttl) ?? [];
    if (!list.includes(r.output_path)) list.push(r.output_path);
    byTtl.set(ttl, list);
  }
  const storage = supabase.storage.from(GENERATIONS_BUCKET_NAME);
  await Promise.all(
    [...byTtl].map(async ([ttl, paths]) => {
      const { data } = await storage.createSignedUrls([...paths, ...paths.map(thumbPathFor)], ttl);
      const signed = new Map<string, string>();
      for (const d of data ?? []) if (d.path && d.signedUrl && !d.error) signed.set(d.path, d.signedUrl);
      for (const p of paths) {
        const view = signed.get(p);
        if (!view) continue;
        out.set(p, { view, save: `${view}${view.includes("?") ? "&" : "?"}download=`, thumb: signed.get(thumbPathFor(p)) ?? null });
      }
    }),
  );
  return out;
}
