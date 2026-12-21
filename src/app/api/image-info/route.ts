import { requireUser } from "@/lib/auth";
import type { ImageInfo } from "@/lib/pin-client";

export const runtime = "nodejs";

// Most ids looked up in one request (a page's gallery).
const MAX_IDS = 60;

/**
 * Image info for up to MAX_IDS generated images at once. A plain route instead of a server action: the browser runs
 * server actions one at a time, so on the Variants page a running plan (or image progress checks) held the lookup back
 * and the viewer showed an empty box where Pin It goes until they finished. An image that isn't finished yet, or
 * couldn't be looked up, is left out, so the viewer asks again later instead of remembering it.
 */
export async function POST(req: Request) {
  let ids: string[] = [];
  try {
    const body = (await req.json()) as { ids?: unknown };
    ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string" && !!x))].slice(0, MAX_IDS) : [];
  } catch {
    return Response.json({ info: {} }, { status: 400 });
  }
  if (!ids.length) return Response.json({ info: {} });
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("generations").select("id, character_id, kind, status, params").in("id", ids);
    if (error) return Response.json({ info: {} });
    const info: Record<string, ImageInfo> = {};
    const seen = new Set<string>();
    for (const row of data ?? []) {
      seen.add(row.id as string);
      if (row.status !== "complete") continue;
      const params = (row.params ?? {}) as { request?: unknown; credits?: number; key_source?: string };
      info[row.id as string] = {
        pin: row.character_id && row.kind !== "reference_sheet" ? (row.character_id as string) : null,
        regen: !!params.request,
        tokens: params.key_source === "server" && typeof params.credits === "number" ? params.credits : null,
      };
    }
    // Not found (deleted, or not this person's): nothing to offer, and no point asking again.
    for (const id of ids) if (!seen.has(id)) info[id] = { pin: null, regen: false, tokens: null };
    return Response.json({ info });
  } catch {
    return Response.json({ info: {} }, { status: 401 });
  }
}
