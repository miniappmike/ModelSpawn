import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Pictures in the email signature (uploaded in Admin → CRM → Signature). Email apps load them without signing in, so
// only files under signature/ are served, and their names are random.
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const p = path.join("/");
  if (path.length !== 2 || path[0] !== "signature" || !/^[0-9a-f-]{36}\.(png|jpe?g|gif|webp)$/i.test(path[1])) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const { data } = await adminClient().storage.from("crm-files").download(p);
  if (!data) return NextResponse.json({ error: "not found" }, { status: 404 });
  const ext = p.split(".").pop()!.toLowerCase();
  const type = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : ext === "webp" ? "image/webp" : "image/jpeg";
  return new Response(new Uint8Array(await data.arrayBuffer()), { headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" } });
}
