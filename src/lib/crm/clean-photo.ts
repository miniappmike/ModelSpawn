import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { MEDIA_BUCKET } from "@/lib/images";
import { previewSourceOf } from "@/lib/marketplace/listing-input";

// Listing previews are watermarked. New Drop emails use the clean picture each preview was made from, which is
// still on the character (character-media). Uploaded previews and ones whose character is gone have no clean copy,
// so those stay as they are (an upload in Blasts is never watermarked).

type Source = { reference_paths: string[] | null; profile_photo_path: string | null; face_sheet_path: string | null; body_sheet_path: string | null };

function originalPath(previewPath: string, c: Source): string | null {
  const s = previewSourceOf(previewPath);
  if (!s) return null;
  if (s.startsWith("reference:")) return (c.reference_paths ?? [])[Number(s.split(":")[1])] ?? null;
  return (s === "profile_photo" ? c.profile_photo_path : s === "face_sheet" ? c.face_sheet_path : c.body_sheet_path) ?? null;
}

/** For each listing, maps its preview paths to the clean originals (character-media paths) where there is one. */
export async function cleanPathsFor(listingIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!listingIds.length) return out;
  const db = adminClient();
  const [{ data: listings }, { data: imgs }] = await Promise.all([
    db.from("marketplace_listings").select("id, source_character_id").in("id", listingIds),
    db.from("listing_images").select("listing_id, storage_path").in("listing_id", listingIds),
  ]);
  const charIds = [...new Set((listings ?? []).map((l) => l.source_character_id as string | null).filter((x): x is string => !!x))];
  if (!charIds.length) return out;
  const { data: chars } = await db.from("characters").select("id, reference_paths, profile_photo_path, face_sheet_path, body_sheet_path").in("id", charIds);
  const charOf = new Map((listings ?? []).map((l) => [l.id as string, (chars ?? []).find((c) => c.id === l.source_character_id) as Source | undefined]));
  for (const i of imgs ?? []) {
    const c = charOf.get(i.listing_id as string);
    const p = c ? originalPath(i.storage_path as string, c) : null;
    if (p) out.set(i.storage_path as string, p);
  }
  return out;
}

/** The clean picture behind one listing preview, or null when there isn't one. */
export async function downloadCleanPhoto(listingId: string, previewPath: string): Promise<Buffer | null> {
  const path = (await cleanPathsFor([listingId])).get(previewPath);
  if (!path) return null;
  const { data } = await adminClient().storage.from(MEDIA_BUCKET).download(path);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}
