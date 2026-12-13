"use server";

import { requireUser } from "@/lib/auth";
import { collectGeneration, quoteGeneration, regenerateGeneration, startGeneration, type CollectResult } from "@/lib/generation";
import { toFailure, type AiFailure } from "@/lib/ai/failure";

// The browser starts a generation, then asks about it every few seconds until it is done. Polling from here (instead of
// waiting for a webhook) works with every person's own key, because only their key can look at their job.
export async function startImageGeneration(raw: unknown): Promise<({ ok: true; generationId: string; free: boolean } | AiFailure)> {
  try {
    const { supabase, user } = await requireUser();
    return { ok: true, ...(await startGeneration(supabase, user, raw)) };
  } catch (e) {
    return toFailure(e);
  }
}

export async function checkImageGeneration(generationId: string): Promise<({ ok: true } & CollectResult) | AiFailure> {
  try {
    const { supabase, user } = await requireUser();
    return { ok: true, ...(await collectGeneration(supabase, user, generationId)) };
  } catch (e) {
    return toFailure(e);
  }
}

export async function quoteImageGeneration(raw: unknown): Promise<{ ok: true; estimatedCost: string | null } | AiFailure> {
  try {
    const { supabase, user } = await requireUser();
    const quote = await quoteGeneration(supabase, user, raw);
    return { ok: true, estimatedCost: quote?.estimatedCost ?? null };
  } catch (e) {
    return toFailure(e);
  }
}

/** The job a Generate press started, by the id the browser sent with it: for a phone that lost the answer. */
export async function findGenerationByRef(clientRef: string): Promise<{ ok: true; generationId: string | null }> {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(clientRef)) return { ok: true, generationId: null };
    const { supabase } = await requireUser();
    const { data } = await supabase
      .from("generations")
      .select("id")
      .eq("params->>client_ref", clientRef)
      .gte("created_at", new Date(Date.now() - 30 * 60_000).toISOString())
      .limit(1)
      .maybeSingle();
    return { ok: true, generationId: (data?.id as string | undefined) ?? null };
  } catch {
    return { ok: true, generationId: null };
  }
}

/** The viewer's Regenerate: runs this image's generation again as a new image (tokens are charged as for any run). */
export async function regenerateImage(generationId: string, clientRef?: string): Promise<({ ok: true; generationId: string; free: boolean } | AiFailure)> {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(generationId)) return { ok: false, error: "That image couldn't be found." };
    if (clientRef && !/^[0-9a-f-]{36}$/i.test(clientRef)) clientRef = undefined;
    const { supabase, user } = await requireUser();
    return { ok: true, ...(await regenerateGeneration(supabase, user, generationId, clientRef)) };
  } catch (e) {
    return toFailure(e);
  }
}

/**
 * What the viewer can offer for a generated image: the character it can be pinned to (not reference sheets), and
 * whether it can be regenerated (its row kept the request) with the tokens the last run cost (null on own keys).
 * Null when it couldn't be looked up or isn't finished yet, so the viewer asks again later instead of remembering it.
 */
export async function getImageInfo(generationId: string): Promise<{ pin: string | null; regen: boolean; tokens: number | null } | null> {
  try {
    const { supabase } = await requireUser();
    const { data } = await supabase.from("generations").select("character_id, kind, status, params").eq("id", generationId).maybeSingle();
    if (!data) return { pin: null, regen: false, tokens: null };
    if (data.status !== "complete") return null;
    const params = (data.params ?? {}) as { request?: unknown; credits?: number; key_source?: string };
    return {
      pin: data.character_id && data.kind !== "reference_sheet" ? (data.character_id as string) : null,
      regen: !!params.request,
      tokens: params.key_source === "server" && typeof params.credits === "number" ? params.credits : null,
    };
  } catch {
    return null;
  }
}
