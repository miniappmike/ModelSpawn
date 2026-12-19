"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { packFiles, selectCharacter, setTattooed } from "@/lib/sheet-pack";
import { requireUser } from "@/lib/auth";
import { limitMessage } from "@/lib/limits";
import { runProfileBuild } from "@/lib/ai/build-profile";
import { isOwnPath, pinnedFolder, readDraftImages } from "@/lib/uploads";
import { MEDIA_BUCKET } from "@/lib/images";
import { characterEditInput, characterInput, parseProfile } from "@/lib/characters";

/** `saved` changes on every successful in-place save (edit page), so the form can show a toast. */
export type CharacterFormState = { error?: string; saved?: number };

function parseForm(formData: FormData) {
  const parsed = characterInput.safeParse({
    name: formData.get("name") ?? "",
    always_keep: formData.get("always_keep") ?? "",
    height: formData.get("height") ?? "",
    weight: formData.get("weight") ?? "",
    lore: formData.get("lore") ?? "",
    last_name: formData.get("last_name") ?? undefined,
    provenance: formData.get("provenance") ?? undefined,
  });
  return parsed;
}

function parseFormEdit(formData: FormData) {
  return characterEditInput.safeParse({
    name: formData.get("name") ?? "",
    always_keep: formData.get("always_keep") ?? "",
    height: formData.get("height") ?? "",
    weight: formData.get("weight") ?? "",
    lore: formData.get("lore") ?? "",
    last_name: formData.get("last_name") ?? undefined,
  });
}

/** True when the database hasn't got the last_name column yet (migration 0044 not run). */
function missingLastName(error: { message: string } | null): boolean {
  return !!error && /last_name/.test(error.message);
}
const LAST_NAME_SOON = "Last names can be saved once the database update (migration 0044) has been run.";

export async function createCharacter(_: CharacterFormState, formData: FormData): Promise<CharacterFormState> {
  const { supabase, user } = await requireUser();
  const parsed = parseForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const draft = readDraftImages(formData, user.id);
  if (!draft.ok) return { error: draft.error };

  const { provenance: _p, last_name, ...rest } = parsed.data;
  // Only sent when filled in, so creating a character still works before migration 0044.
  const fields = last_name ? { ...rest, last_name } : rest;
  const profile = parseProfile(formData);
  const { data, error } = await supabase
    .from("characters")
    .insert({ ...fields, ...draft.images, user_id: user.id, profile, provenance_attested_at: new Date().toISOString() })
    .select("id")
    .single();
  if (missingLastName(error)) return { error: LAST_NAME_SOON };
  if (error) return { error: error.message.includes("character_limit_reached") ? limitMessage("characters") : error.message };

  revalidatePath("/characters");

  // "Save and build profile": generate the profile right after saving. The character exists either way,
  // so the page it lands on says what happened.
  let notice = "saved";
  if (formData.get("build") === "1") {
    const built = await runProfileBuild(supabase, user.id, data.id);
    notice = built.ok ? "built" : (built.code ?? "failed");
  }
  redirect(`/characters/${data.id}?notice=${notice}`);
}

export async function updateCharacter(id: string, _: CharacterFormState, formData: FormData): Promise<CharacterFormState> {
  const { supabase } = await requireUser();
  const parsed = parseFormEdit(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { last_name, ...fields } = parsed.data;
  const profile = parseProfile(formData);
  const save = (withLastName: boolean) =>
    supabase
      .from("characters")
      .update({ ...fields, ...(withLastName ? { last_name: last_name ?? null } : {}), profile, updated_at: new Date().toISOString() })
      .eq("id", id);

  let { error } = await save(last_name !== undefined);
  // Before migration 0044 there's no last_name column: an empty last name saves everything else as before.
  if (missingLastName(error)) {
    if (last_name) return { error: LAST_NAME_SOON };
    ({ error } = await save(false));
  }
  if (error) return { error: error.message };

  revalidatePath("/characters");
  return { saved: Date.now() };
}

export async function deleteCharacter(id: string) {
  const { supabase, user } = await requireUser();
  const c = await selectCharacter<{ profile_photo_path: string | null; face_sheet_path: string | null; body_sheet_path: string | null; reference_paths: string[]; sheet_pack?: unknown }>(
    supabase,
    id,
    "profile_photo_path, face_sheet_path, body_sheet_path, reference_paths, sheet_pack",
  );
  await supabase.from("characters").delete().eq("id", id);
  // Remove the character's stored images too, so deleted characters do not keep using storage.
  const files = [c?.profile_photo_path, c?.face_sheet_path, c?.body_sheet_path, ...(c?.reference_paths ?? [])].filter(
    (p): p is string => !!p && isOwnPath(user.id, p),
  );
  files.push(...packFiles(user.id, c?.sheet_pack));
  // Every image ever pinned to her goes too, including ones that were replaced or taken off her references.
  if (c) {
    const folder = `${user.id}/${pinnedFolder(id)}`;
    const { data: pinned } = await supabase.storage.from(MEDIA_BUCKET).list(folder, { limit: 1000 });
    files.push(...(pinned ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`));
  }
  const remove = [...new Set(files)];
  if (remove.length) await supabase.storage.from(MEDIA_BUCKET).remove(remove);
  revalidatePath("/characters");
  redirect("/characters");
}

/**
 * The "She has tattoos" box on her page. Only with it on do her image prompts mention tattoos (copied from her sheets);
 * off, the word never appears. Also set when her body sheet is made with "No tattoos" unchecked.
 */
export async function setCharacterTattoos(id: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (typeof id !== "string" || typeof on !== "boolean") return { ok: false, error: "That request wasn't valid." };
  const { supabase } = await requireUser();
  // RLS limits the read and the update to her owner's own characters.
  if (!(await setTattooed(supabase, id, on))) return { ok: false, error: "Couldn't save that. Try again." };
  revalidatePath(`/characters/${id}`);
  return { ok: true };
}
