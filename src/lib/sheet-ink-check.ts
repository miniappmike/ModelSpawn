import type { SupabaseClient } from "@supabase/supabase-js";
import { getUserTextClient } from "@/lib/ai/text-client";
import { askJson } from "@/lib/ai/json";
import { MEDIA_BUCKET, shrinkForVision, toDataUri } from "@/lib/images";
import { INK_CHECK_PROMPT, parseInkReply } from "@/lib/ai/prompts/ink-check";

/** Generated images (a face sheet just made in the wizard) live in their own bucket, marked with this prefix. */
const GEN_PREFIX = "gen:";
const GENERATIONS_BUCKET = "generations";

/**
 * For a body sheet with "Keep her tattoos" unticked: which of the sheet's images (@image1 her face, then her body
 * photos) show tattoos, so the prompt can say that ink isn't hers. Without a vision model, or if anything fails, it
 * answers none, and the prompt then never mentions tattoos (owner's rule).
 */
export async function inkedImageTags(supabase: SupabaseClient, userId: string, paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  try {
    const { client, imageMaxEdge } = await getUserTextClient(supabase, userId, "vision", "sheet");
    const images = await Promise.all(
      paths.map(async (p) => {
        const gen = p.startsWith(GEN_PREFIX);
        const { data, error } = await supabase.storage.from(gen ? GENERATIONS_BUCKET : MEDIA_BUCKET).download(gen ? p.slice(GEN_PREFIX.length) : p);
        if (error || !data) throw new Error("Could not load an image");
        return toDataUri(await shrinkForVision(Buffer.from(await data.arrayBuffer()), Math.min(1024, imageMaxEdge ?? 1024)));
      }),
    );
    const found = parseInkReply(await askJson(client, { prompt: INK_CHECK_PROMPT(paths.length), images }), paths.length);
    return found.map((i) => `@image${i}`);
  } catch {
    return [];
  }
}
