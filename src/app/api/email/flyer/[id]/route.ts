import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { parseFrame } from "@/lib/crm/flyer";
import { flyerJpeg, framedPhoto } from "@/lib/crm/flyer-image";

export const runtime = "nodejs";
export const maxDuration = 30;

// The New Drop flyer picture in a blast email (and in Admin's preview). Public, since email apps fetch it without
// signing in; the blast id is a random UUID. ?v= changes whenever the blast is edited, so each version caches forever.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const db = adminClient();
  const { data: blast } = await db.from("crm_blasts").select("listing_id, image_path, image_bucket, frame").eq("id", id).maybeSingle();
  if (!blast?.listing_id) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { data: listing } = await db.from("marketplace_listings").select("name, price_cents").eq("id", blast.listing_id).maybeSingle();
  if (!listing) return NextResponse.json({ error: "not found" }, { status: 404 });

  let photo: string | null = null;
  if (blast.image_path) {
    const bucket = blast.image_bucket === "crm-files" ? "crm-files" : "marketplace-previews";
    const { data: file } = await db.storage.from(bucket).download(blast.image_path as string);
    if (file) photo = await framedPhoto(Buffer.from(await file.arrayBuffer()), parseFrame(blast.frame)).catch(() => null);
  }
  const versioned = new URL(req.url).searchParams.has("v");
  const jpg = await flyerJpeg({ name: listing.name as string, priceCents: listing.price_cents as number, photo });
  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60" },
  });
}
