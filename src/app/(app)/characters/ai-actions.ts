"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { toFailure, type AiFailure } from "@/lib/ai/failure";
import { runProfileBuild, saveBuiltProfile } from "@/lib/ai/build-profile";
import { PROFILE_FIELDS, type CharacterProfile } from "@/lib/characters";
import { selectCharacter, type PackCharacter } from "@/lib/sheet-pack";

export type AiResult<T> = ({ ok: true } & T) | AiFailure;

const failure = toFailure;

/**
 * Builds her profile from her images. runProfileBuild also reads her sheets into the sheet pack once it's saved.
 * `review`: a rebuild over a profile she already has. Nothing is saved; the page asks Save character / Cancel and
 * saves with saveProfile.
 */
export async function buildProfile(characterId: string, opts: { review?: boolean } = {}): Promise<AiResult<{ profile: CharacterProfile }>> {
  try {
    const { supabase, user } = await requireUser();
    const result = await runProfileBuild(supabase, user.id, characterId, { save: !opts.review });
    if (result.ok && !opts.review) revalidatePath("/characters");
    return result;
  } catch (e) {
    return failure(e);
  }
}

/** Saves a profile the user chose to keep from the rebuild pop-up ("Save character"). */
export async function saveProfile(characterId: string, input: CharacterProfile): Promise<AiResult<{ profile: CharacterProfile }>> {
  try {
    const { supabase, user } = await requireUser();
    const profile: CharacterProfile = {};
    for (const { key } of PROFILE_FIELDS) {
      const v = input?.[key];
      if (typeof v === "string" && v.trim()) profile[key] = v.trim().slice(0, 2000);
    }
    // RLS only returns her if she is theirs.
    const c = await selectCharacter<PackCharacter>(supabase, characterId, "id, face_sheet_path, body_sheet_path, sheet_pack");
    if (!c) return { ok: false, error: "Character not found" };
    await saveBuiltProfile(supabase, user.id, c, profile);
    revalidatePath("/characters");
    return { ok: true, profile };
  } catch (e) {
    return failure(e);
  }
}
