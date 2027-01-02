import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserTextClient } from "@/lib/ai/text-client";
import { askJson } from "@/lib/ai/json";
import { BODY_READ_PROMPT, parseBodyRead, type BodyRead } from "@/lib/ai/prompts/body-read";
import { MEDIA_BUCKET, shrinkForVision, toDataUri } from "@/lib/images";

/** The sheet never waits longer than this for the reading. */
const READ_TIMEOUT_MS = 60_000;

/**
 * Reads her build from the body photos so the sheet prompt can state it in words. Without a vision model, or if the
 * model declines, fails or is slow, it answers null and the sheet uses its usual wording.
 */
export async function readBody(supabase: SupabaseClient, userId: string, paths: string[], blend: boolean): Promise<BodyRead | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(supabase, userId, paths, blend), late]);
  } catch (e) {
    console.warn(`[body-read] not used: ${e instanceof Error ? e.message : "failed"}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function read(supabase: SupabaseClient, userId: string, paths: string[], blend: boolean): Promise<BodyRead | null> {
  const { client, imageMaxEdge } = await getUserTextClient(supabase, userId, "vision", "sheet");
  const images = await Promise.all(
    paths.map(async (p) => {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(p);
      if (error || !data) throw new Error("Could not load a body photo");
      return toDataUri(await shrinkForVision(Buffer.from(await data.arrayBuffer()), Math.min(1024, imageMaxEdge ?? 1024)));
    }),
  );
  return parseBodyRead(await askJson(client, { prompt: BODY_READ_PROMPT(paths.length, blend), images }));
}
