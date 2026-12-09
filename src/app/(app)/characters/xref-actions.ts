"use server";

import { requireUser } from "@/lib/auth";
import { MAX_X_REFERENCES } from "@/lib/reference-limits";

/** How many X Reference photos a character of the signed-in person has (at most what is sent), for the token price. */
export async function getXRefCount(characterId: string): Promise<number> {
  try {
    const { supabase } = await requireUser();
    const { data } = await supabase.from("characters").select("x_reference_paths").eq("id", characterId).maybeSingle();
    const paths = (data as { x_reference_paths?: string[] | null } | null)?.x_reference_paths ?? [];
    return Math.min(paths.length, MAX_X_REFERENCES);
  } catch {
    return 0;
  }
}
