import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { parseFrame } from "@/lib/crm/flyer";
import { flyerJpeg, framedPhoto } from "@/lib/crm/flyer-image";
import { downloadCleanPhoto } from "@/lib/crm/clean-photo";

// Drawing the flyer takes a few seconds (fonts, her photo, the picture itself), which made the picture in the email
// slow to appear. Each version is drawn once, saved in the private crm-files bucket, and served from there after.
const cachePath = (id: string, version: string) => `flyer-cache/clean-${id}-${version.replace(/[^0-9a-z]/gi, "")}.jpg`;

async function drawFlyer(id: string): Promise<Buffer | null> {
  const db = adminClient();
  // Price Drop blasts (migration 0049) keep the was/now prices their flyer shows.
  let { data: blast, error } = await db.from("crm_blasts").select("listing_id, image_path, image_bucket, frame, kind, price_from_cents, price_to_cents").eq("id", id).maybeSingle();
  if (error) ({ data: blast } = await db.from("crm_blasts").select("listing_id, image_path, image_bucket, frame").eq("id", id).maybeSingle());
  if (!blast?.listing_id) return null;
  const price = blast as { kind?: string; price_from_cents?: number | null; price_to_cents?: number | null };
  const was = price.kind === "price" && price.price_from_cents ? price.price_from_cents : null;
  const { data: listing } = await db.from("marketplace_listings").select("name, price_cents").eq("id", blast.listing_id).maybeSingle();
  if (!listing) return null;
  let photo: string | null = null;
  if (blast.image_path) {
    const bucket = blast.image_bucket === "crm-files" ? "crm-files" : "marketplace-previews";
    // A listing preview is watermarked: use the clean picture it was made from when she still has it.
    let bytes = bucket === "marketplace-previews" ? await downloadCleanPhoto(blast.listing_id as string, blast.image_path as string).catch(() => null) : null;
    if (!bytes) {
      const { data: file } = await db.storage.from(bucket).download(blast.image_path as string);
      bytes = file ? Buffer.from(await file.arrayBuffer()) : null;
    }
    if (bytes) photo = await framedPhoto(bytes, parseFrame(blast.frame)).catch(() => null);
  }
  return flyerJpeg({ name: listing.name as string, priceCents: was && price.price_to_cents ? price.price_to_cents : (listing.price_cents as number), photo, wasCents: was });
}

/** The flyer JPEG for a blast. With a version it comes from the saved copy when there is one, and is saved otherwise. */
export async function flyerFor(id: string, version: string | null): Promise<Buffer | null> {
  if (!version) return drawFlyer(id);
  const db = adminClient();
  const path = cachePath(id, version);
  const { data: saved } = await db.storage.from("crm-files").download(path);
  if (saved) return Buffer.from(await saved.arrayBuffer());
  const jpg = await drawFlyer(id);
  if (jpg) await db.storage.from("crm-files").upload(path, jpg, { contentType: "image/jpeg", upsert: true });
  return jpg;
}

/** Draws and saves the flyer before emails go out, so the first person to open one doesn't wait. Never throws. */
export async function warmFlyer(id: string, version: string | number) {
  await flyerFor(id, String(version)).catch(() => null);
}
