import { getPinnedPath, pinToReferences, unpinFromReferences } from "@/app/(app)/characters/pin-actions";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Pin It, Unpin, and the "already pinned?" lookup, for the Pin It button. A plain route instead of server actions: the
 * browser runs server actions one at a time, so while a long action ran on the page (a Variants plan, image progress
 * checks) Pin It sat waiting behind it.
 */
export async function POST(req: Request) {
  let body: { op?: unknown; generationId?: unknown; characterId?: unknown; path?: unknown; replaceLast?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Bad request" }, { status: 400 });
  }
  const generationId = typeof body.generationId === "string" ? body.generationId : "";
  const characterId = typeof body.characterId === "string" ? body.characterId : "";
  if (!characterId) return Response.json({ ok: false, error: "Bad request" }, { status: 400 });
  if (body.op === "status") return Response.json(generationId ? await getPinnedPath(generationId, characterId) : null);
  if (body.op === "pin" && generationId) return Response.json(await pinToReferences({ generationId, characterId, replaceLast: body.replaceLast === true }));
  if (body.op === "unpin" && typeof body.path === "string") return Response.json(await unpinFromReferences({ characterId, path: body.path }));
  return Response.json({ ok: false, error: "Bad request" }, { status: 400 });
}
