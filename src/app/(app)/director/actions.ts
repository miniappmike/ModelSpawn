"use server";

import { phoneWriterRule } from "@/lib/ai/prompts/phone";
import { loadPhone } from "@/lib/character-phone";
import { requireUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/ratelimit";
import { withDaily } from "@/lib/daily-limits";
import { toFailure, type AiFailure } from "@/lib/ai/failure";
import { UserFacingError } from "@/lib/errors";
import { isOwnPath } from "@/lib/uploads";
import { loadForVision } from "@/lib/character-images";
import { getUserTextClient, withDeclineFallback } from "@/lib/ai/text-client";
import { looksLikeRefusal } from "@/lib/ai/refusal";
import { directorEditTask, MAX_EDIT_CHANGES } from "@/lib/ai/prompts/director-edit";

const EDGE = 1024;

/** Director "Edit a photo": reads the photo and writes an edit prompt from the person's words. Counts as one prompt run. */
export async function writeDirectorEdit(input: { photoPath: string; extraCount?: number; changes: string; keepHer: boolean; characterId?: string }): Promise<{ ok: true; text: string } | AiFailure> {
  try {
    const { supabase, user } = await requireUser();
    await enforceRateLimit(user.id, "llm", 20, 60);
    const changes = String(input.changes ?? "").trim().slice(0, MAX_EDIT_CHANGES);
    if (!changes) throw new UserFacingError("Describe what should change first.");
    if (typeof input.photoPath !== "string" || !isOwnPath(user.id, input.photoPath)) throw new UserFacingError("Add the photo again.");
    const text = await withDaily(supabase, user.id, "runs", async () => {
      const { client, imageMaxEdge, model, handlesDecline } = await getUserTextClient(supabase, user.id, "vision", "prompt");
      const [photo] = await loadForVision(supabase, [{ label: "the photo to edit", path: input.photoPath }], Math.min(EDGE, imageMaxEdge ?? EDGE));
      // With Keep likeness on, her own phone goes in too (RLS keeps this to the person's own characters).
      const ph = input.keepHer && typeof input.characterId === "string" ? await loadPhone(supabase, input.characterId) : { description: null, path: null };
      const phoneImg = ph.path ? await loadForVision(supabase, [{ label: "her phone", path: ph.path }], 768).catch(() => []) : [];
      const rule = phoneWriterRule({ description: ph.description, imageLabel: phoneImg.length ? "the second image you are shown (a photo of her phone; it is not sent to the image model)" : null });
      const base = directorEditTask(changes, !!input.keepHer, Math.max(0, Math.min(9, Number(input.extraCount) || 0)));
      const task = { prompt: rule ? `${base}\n\n${rule}` : base, images: [photo.dataUri, ...phoneImg.map((x) => x.dataUri)] };
      const out = String(await withDeclineFallback(supabase, user.id, "prompt", { client, model, handlesDecline }, "llm", (cl) => cl.run(task))).trim();
      if (!out || looksLikeRefusal(out)) throw new UserFacingError("Couldn't write that edit. Try again, or press Generate to use your own words.");
      return out.slice(0, MAX_EDIT_CHANGES);
    });
    return { ok: true, text };
  } catch (e) {
    return toFailure(e);
  }
}
