"use server";

import { requireUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/ratelimit";
import { withDaily } from "@/lib/daily-limits";
import { toFailure, type AiFailure } from "@/lib/ai/failure";
import { VIBES_CREDITS } from "@/lib/plans";
import { runVibes, type VibesResult } from "@/lib/vibes-run";
import type { SpiceLevel } from "@/lib/variants-meta";

/**
 * Vibes shoot: reads the vibe photo (any photo with the look they want) and plans 10 shots of her. One press costs
 * VIBES_CREDITS on the platform's key and one prompt run of today's allowance; nothing on their own key.
 */
export async function writeVibeShoot(input: { imagePath: string; characterId: string; note?: string; spice?: SpiceLevel | null }): Promise<({ ok: true } & VibesResult) | AiFailure> {
  try {
    const { supabase, user } = await requireUser();
    await enforceRateLimit(user.id, "llm", 20, 60);
    return { ok: true, ...(await withDaily(supabase, user.id, "runs", () => runVibes(supabase, user.id, input), { credits: VIBES_CREDITS, reason: "vibes" })) };
  } catch (e) {
    return toFailure(e);
  }
}
