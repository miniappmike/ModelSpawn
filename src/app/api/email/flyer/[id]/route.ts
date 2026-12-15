import { NextResponse } from "next/server";
import { flyerFor } from "@/lib/crm/flyer-cache";

export const runtime = "nodejs";
export const maxDuration = 30;

// The New Drop flyer picture in a blast email (and in Admin's preview). Public, since email apps fetch it without
// signing in; the blast id is a random UUID. ?v= changes whenever the blast is edited, so each version is drawn once,
// saved, and cached forever by Vercel's CDN and the email app.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const version = new URL(req.url).searchParams.get("v");
  const jpg = await flyerFor(id, version);
  if (!jpg) return NextResponse.json({ error: "not found" }, { status: 404 });
  const cache = version ? "public, max-age=31536000, immutable" : "public, max-age=60";
  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": cache, "CDN-Cache-Control": cache },
  });
}
