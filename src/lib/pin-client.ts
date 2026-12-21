import type { getPinnedPath, pinToReferences, unpinFromReferences } from "@/app/(app)/characters/pin-actions";

// Browser side of /api/pin and /api/image-info. Plain requests run alongside each other, unlike server actions, which
// the browser runs one at a time (so a long Variants plan held Pin It back).

async function post<T>(url: string, body: unknown, fallback: T): Promise<T> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

/** What the image viewer can offer for a generated image: the character to pin it to (not reference sheets), and
 * whether it can be regenerated (its row kept the request) with the tokens the last run cost (null on own keys). */
export type ImageInfo = { pin: string | null; regen: boolean; tokens: number | null };

type PinResult = Awaited<ReturnType<typeof pinToReferences>>;
type UnpinResult = Awaited<ReturnType<typeof unpinFromReferences>>;

export const pinImage = (input: { generationId: string; characterId: string; replaceLast?: boolean }) =>
  post<PinResult>("/api/pin", { op: "pin", ...input }, { ok: false, error: "Couldn't pin it. Try again." });

export const unpinImage = (input: { characterId: string; path: string }) =>
  post<UnpinResult>("/api/pin", { op: "unpin", ...input }, { ok: false, error: "Couldn't unpin it. Try again." });

export const pinnedPath = (generationId: string, characterId: string) =>
  post<Awaited<ReturnType<typeof getPinnedPath>>>("/api/pin", { op: "status", generationId, characterId }, null);

/** Info for these generated images; ones that aren't finished or couldn't be looked up are missing. */
export const imageInfo = (ids: string[]) => post<{ info?: Record<string, ImageInfo> }>("/api/image-info", { ids }, {}).then((r) => r.info ?? {});
