import { adminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// A 1×1 picture at the bottom of each CRM email. When the email app loads it, the email shows as opened in Admin → CRM.
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (/^[0-9a-f-]{36}$/i.test(id)) {
    await adminClient().from("crm_emails").update({ opened_at: new Date().toISOString() }).eq("id", id).is("opened_at", null);
  }
  return new Response(new Uint8Array(GIF), { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, max-age=0" } });
}
