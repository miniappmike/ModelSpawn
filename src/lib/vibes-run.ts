import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UserFacingError } from "@/lib/errors";
import { isOwnPath } from "@/lib/uploads";
import { loadForVision } from "@/lib/character-images";
import { selectCharacter } from "@/lib/sheet-pack";
import { recentPoses, rememberPoses, RECENT_SEND } from "@/lib/recent-poses";
import { getUserTextClient, withDeclineFallback } from "@/lib/ai/text-client";
import { askJson } from "@/lib/ai/json";
import { SOCIAL_POSES, shuffleArr } from "@/lib/ai/prompts/pools";
import { parseVibes, vibesPrompt, type VibeRead, type VibeShot } from "@/lib/ai/prompts/vibes";
import { isSpice, type SpiceLevel } from "@/lib/variants-meta";
import { VIBE_SHOTS, MAX_VIBE_NOTE } from "@/lib/vibes-meta";

/** The vibe photo is read at this size. */
const EDGE = 1024;

export interface VibesResult {
  vibe: VibeRead;
  shots: VibeShot[];
}

/**
 * Plans a Vibes shoot for one of the person's characters: reads the vibe photo (any photo, not necessarily her) and
 * writes VIBE_SHOTS shot briefs. Each brief runs through Director on Generate, which needs her two reference sheets.
 */
export async function runVibes(
  supabase: SupabaseClient,
  userId: string,
  input: { imagePath: string; characterId: string; note?: string; spice?: SpiceLevel | null },
  random: () => number = Math.random,
): Promise<VibesResult> {
  if (!isOwnPath(userId, input.imagePath)) throw new UserFacingError("Add the photo whose vibe you want.");
  const c = await selectCharacter<{ id: string; face_sheet_path: string | null; body_sheet_path: string | null }>(supabase, input.characterId, "id, face_sheet_path, body_sheet_path");
  if (!c) throw new UserFacingError("Character not found.");
  if (!c.face_sheet_path || !c.body_sheet_path) throw new UserFacingError("A Vibes shoot needs her face sheet and body sheet. Make them on her character page first.");
  const note = String(input.note ?? "").trim().slice(0, MAX_VIBE_NOTE);
  const spice = isSpice(input.spice) ? input.spice : undefined;

  const { client, imageMaxEdge, model, handlesDecline } = await getUserTextClient(supabase, userId, "vision", "vibes");
  const recent = (await recentPoses(supabase, userId)).poses.slice(-RECENT_SEND);
  const prompt = vibesPrompt({ n: VIBE_SHOTS, note, recent, inspo: shuffleArr(SOCIAL_POSES, random).slice(0, 6), ...(spice ? { spice } : {}) });
  const [photo] = await loadForVision(supabase, [{ label: "vibe photo", path: input.imagePath }], Math.min(EDGE, imageMaxEdge ?? EDGE));
  const raw = await withDeclineFallback(supabase, userId, "vibes", { client, model, handlesDecline }, "llm", (cl) => askJson(cl, { prompt, images: [photo.dataUri] }));
  let plan: VibesResult;
  try {
    plan = parseVibes(raw, VIBE_SHOTS);
  } catch {
    throw new UserFacingError("The model did not plan any shots. Try again.");
  }
  await rememberPoses(supabase, userId, plan.shots.map((s) => s.pose ?? "").filter(Boolean)).catch(() => {});
  return plan;
}
