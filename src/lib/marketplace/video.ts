import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { VIDEO_BUCKET } from "./listing-input";

export { VIDEO_BUCKET };
const SIGNED_FOR_SECONDS = 3600;

/**
 * Each listing's preview video path, read with the service role (the column is hidden from API users). Only call with
 * ids the caller may see. Before migration 0040 runs the column doesn't exist: that, or any other error, means no video,
 * so pages look exactly as before.
 */
export async function videoPathsFor(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    const { data, error } = await adminClient().from("marketplace_listings").select("id, preview_video_path").in("id", ids);
    if (error) return out;
    for (const r of (data ?? []) as { id: string; preview_video_path: string | null }[]) if (r.preview_video_path) out.set(r.id, r.preview_video_path);
  } catch {
    // No video rather than a broken page.
  }
  return out;
}

/** A one-hour link to a stored video, or null when it can't be signed (missing file, no bucket yet). */
export async function signVideo(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  try {
    const { data } = await adminClient().storage.from(VIDEO_BUCKET).createSignedUrl(path, SIGNED_FOR_SECONDS);
    return data?.signedUrl ?? null;
  } catch {
    return null;
  }
}

/** Read the clip and its speed together. Keep older installations playable before 0048. */
export async function previewVideoFor(listingId: string) {
  const { data, error } = await adminClient().from("marketplace_listings")
    .select("preview_video_path, preview_video_speed").eq("id", listingId).maybeSingle();
  if (error) {
    return { video: await signVideo((await videoPathsFor([listingId])).get(listingId)), videoSpeed: 1 };
  }
  return { video: await signVideo(data?.preview_video_path), videoSpeed: Number(data?.preview_video_speed ?? 1) };
}
