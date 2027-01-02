import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserTextClient } from "@/lib/ai/text-client";
import { askJson } from "@/lib/ai/json";
import { ModelDeclinedError } from "@/lib/ai/refusal";
import { ProviderError } from "@/lib/ai/providers/text";
import { BODY_READ_PROMPT, parseBodyRead, type BodyRead } from "@/lib/ai/prompts/body-read";
import { MEDIA_BUCKET, shrinkForVision, toDataUri } from "@/lib/images";

/** The sheet never waits longer than this for the reading. */
const READ_TIMEOUT_MS = 60_000;

/**
 * Reads her build from the body photos so the sheet prompt can state it in words. Without a vision model, or if
 * every model declines, or it fails or is slow, it answers null and the sheet uses its usual wording.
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
  const made = await getUserTextClient(supabase, userId, "vision", "sheet");
  const { client, imageMaxEdge } = made;
  const images = await Promise.all(
    paths.map(async (p) => {
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(p);
      if (error || !data) throw new Error("Could not load a body photo");
      return toDataUri(await shrinkForVision(Buffer.from(await data.arrayBuffer()), Math.min(1024, imageMaxEdge ?? 1024)));
    }),
  );
  const task = { prompt: BODY_READ_PROMPT(paths.length, blend), images };
  let reply: unknown;
  let by = "main model";
  try {
    reply = await askJson(client, task);
  } catch (e) {
    if (!declined(e)) throw e;
    const other = await otherModel(supabase, userId, made, e);
    if (!other) throw new Error(`${e instanceof Error ? e.message : "declined"} (no other model to ask)`);
    by = "second model";
    reply = await askJson(other, task);
  }
  const found = parseBodyRead(reply);
  console.info(`[body-read] ${by}: ${found ? Object.entries(found).map(([k, v]) => `${k} ${v}`).join(", ") : "nothing usable"}`);
  return found;
}

/** The model said no in words, or its provider turned the photos down ("The selected model declined this content"). */
const declined = (e: unknown) => e instanceof ModelDeclinedError || (e instanceof ProviderError && /\bdeclined this (?:content|request)\b/i.test(e.message));

/**
 * Who reads the photos when the vision model won't: the admin's failsafe model on the platform's key, or the person's
 * own Text model. The client already goes to the failsafe when the model says no in words, but not when the provider
 * turns the photos down. Null when there is nobody else to ask.
 */
async function otherModel(supabase: SupabaseClient, userId: string, made: Awaited<ReturnType<typeof getUserTextClient>>, e: unknown) {
  if (made.handlesDecline && e instanceof ModelDeclinedError) return null;
  if (made.failsafe) return made.failsafe.client;
  if (!made.ownKey) return null;
  const alt = await getUserTextClient(supabase, userId, "llm", "sheet");
  return alt.model === made.model ? null : alt.client;
}
