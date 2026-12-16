"use server";

import { MAX_PHONE_DESCRIPTION } from "@/lib/ai/prompts/phone";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { signedUrlMap } from "@/lib/media-urls";
import { MEDIA_BUCKET } from "@/lib/images";
import { listGenerations } from "@/lib/generation-list";
import { isOwnPath, isPendingPath, isPinnedPath, rawPath } from "@/lib/uploads";

// Step 1 of an upload: hand the browser a one-time signed URL for a raw file in the user's folder.
export async function requestUpload(): Promise<{ path: string; token: string } | { error: string }> {
  const { supabase, user } = await requireUser();
  const path = rawPath(user.id);
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "Could not start upload" };
  return { path, token: data.token };
}

const COLUMN = {
  profile_photo: "profile_photo_path",
  face_sheet: "face_sheet_path",
  body_sheet: "body_sheet_path",
} as const;

export async function removeCharacterImage(
  characterId: string,
  slot: keyof typeof COLUMN | "reference" | "x_reference" | "phone",
  path?: string,
) {
  const { supabase, user } = await requireUser();
  if (slot === "phone") {
    const { data: x } = await supabase.from("characters").select("phone_photo_path").eq("id", characterId).maybeSingle();
    const old = (x?.phone_photo_path as string | null) ?? null;
    if (!old) return;
    await supabase.from("characters").update({ phone_photo_path: null }).eq("id", characterId);
    if (isOwnPath(user.id, old)) await supabase.storage.from(MEDIA_BUCKET).remove([old]);
    revalidatePath(`/characters/${characterId}`);
    return;
  }
  if (slot === "x_reference") {
    const { data: x } = await supabase.from("characters").select("x_reference_paths").eq("id", characterId).maybeSingle();
    const list = (x?.x_reference_paths as string[] | null) ?? [];
    if (!path || !list.includes(path)) return;
    await supabase.from("characters").update({ x_reference_paths: list.filter((p) => p !== path) }).eq("id", characterId);
    if (isOwnPath(user.id, path)) await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    revalidatePath(`/characters/${characterId}`);
    return;
  }
  const { data: c } = await supabase
    .from("characters")
    .select("reference_paths, profile_photo_path, face_sheet_path, body_sheet_path")
    .eq("id", characterId)
    .maybeSingle();
  if (!c) return;

  let removed: string | null = null;
  if (slot === "reference") {
    if (!path || !c.reference_paths.includes(path)) return;
    removed = path;
    await supabase.from("characters").update({ reference_paths: c.reference_paths.filter((p: string) => p !== path) }).eq("id", characterId);
  } else {
    removed = c[COLUMN[slot]];
    await supabase.from("characters").update({ [COLUMN[slot]]: null }).eq("id", characterId);
  }
  // A pinned image stays in storage until she or the account is deleted; it is only taken off her references here.
  if (removed && isOwnPath(user.id, removed) && !isPinnedPath(removed)) await supabase.storage.from(MEDIA_BUCKET).remove([removed]);
  revalidatePath(`/characters/${characterId}`);
}

/** Saves a new order for her reference photos (the first is her cover). Must be exactly the photos she has. */
export async function reorderReferences(characterId: string, paths: string[]): Promise<{ error?: string }> {
  const { supabase } = await requireUser();
  const { data: c } = await supabase.from("characters").select("reference_paths").eq("id", characterId).maybeSingle();
  if (!c) return { error: "Character not found" };
  const have = c.reference_paths as string[];
  if (paths.length !== have.length || new Set(paths).size !== paths.length || !paths.every((p) => have.includes(p))) {
    return { error: "Her photos changed. Reload the page and try again." };
  }
  const { error } = await supabase.from("characters").update({ reference_paths: paths, updated_at: new Date().toISOString() }).eq("id", characterId);
  if (error) return { error: error.message };
  revalidatePath("/characters");
  revalidatePath(`/characters/${characterId}`);
  // The dashboard's big picture is her cover (the first reference photo).
  revalidatePath("/dashboard");
  return {};
}

/** Her reference photos in order, with view links, for the images pop-up when it is opened outside the Characters page (the dashboard). */
export async function getCharacterReferences(characterId: string): Promise<{ label: string; url: string; refPath: string }[]> {
  const { supabase } = await requireUser();
  const { data: c } = await supabase.from("characters").select("reference_paths").eq("id", characterId).maybeSingle();
  const paths = ((c?.reference_paths as string[] | null) ?? []).filter(Boolean);
  const urls = await signedUrlMap(supabase, paths);
  return paths.flatMap((p, i) => (urls[p] ? [{ label: `Reference ${i + 1}`, url: urls[p], refPath: p }] : []));
}

// Removes an image uploaded on the new-character page that was never attached to a character.
export async function removePendingImage(path: string) {
  const { supabase, user } = await requireUser();
  if (!isPendingPath(user.id, path)) return;
  await supabase.storage.from(MEDIA_BUCKET).remove([path]);
}

/** An image made for a character that is still on the server (the 72 hour limit hasn't passed). */
export interface CharacterGeneration {
  id: string;
  label: string;
  url: string;
  /** Small copy for the grid (null: use url). */
  thumbUrl?: string | null;
  downloadUrl: string | null;
  prompt: string | null;
  expiresAt: string;
  kind?: string;
}

/**
 * The magnifier on a character's card: every image generated for her that is still there, newest first. Her reference
 * photos are a separate pack (what she has pinned), shown on her own page.
 */
export async function getCharacterGenerations(characterId: string): Promise<CharacterGeneration[]> {
  const { supabase, user } = await requireUser();
  const all = await listGenerations(supabase, user, 200);
  return all
    .filter((g) => g.characterId === characterId && g.state === "ready" && g.previewUrl)
    .map((g) => ({ id: g.id, label: g.kindLabel, url: g.previewUrl as string, thumbUrl: g.thumbUrl, downloadUrl: g.downloadUrl, prompt: g.prompt, kind: g.kind, expiresAt: g.expiresAt ?? new Date().toISOString() }));
}

/** Saves the description of her phone (empty clears it). Needs migration 0037. */
export async function savePhoneDescription(characterId: string, description: string): Promise<{ ok: boolean; error?: string }> {
  const { supabase } = await requireUser();
  const text = String(description ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_PHONE_DESCRIPTION);
  const { error } = await supabase.from("characters").update({ phone_description: text || null, updated_at: new Date().toISOString() }).eq("id", characterId);
  if (error) return { ok: false, error: "Couldn't save her phone. Has migration 0037 been run?" };
  revalidatePath(`/characters/${characterId}`);
  return { ok: true };
}
