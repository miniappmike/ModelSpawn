import "server-only";
import { env } from "@/env";
import { getImageProvider } from "@/lib/ai/providers/registry";
import { ProviderError } from "@/lib/ai/providers/text";

export type ModelCheck = { ok: true; note?: string } | { ok: false; error: string };

/**
 * Whether a SpicyAPI key may use an image model, without making an image: a price quote for a tiny request. A refused
 * or unknown model fails; any other complaint about the made-up request still means the model is there.
 */
export async function checkImageModel(apiKey: string, model: string): Promise<ModelCheck> {
  try {
    await getImageProvider("spicyapi").quote({
      apiKey,
      model,
      input: { prompt: "Model check", imageUrls: [`${env.NEXT_PUBLIC_APP_URL}/icons/icon-512.png`], resolution: "1k", aspectRatio: "1:1", outputFormat: "jpeg" },
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof ProviderError) {
      if (e.reason === "model_not_allowed") return { ok: false, error: "This key isn't allowed to use that model. Add it to the key's Allowed models on SpicyAPI, then try again." };
      if (e.reason === "model_not_found") return { ok: false, error: "SpicyAPI has no model with that ID. Check the spelling." };
      if (e.status === 400) return { ok: true, note: "SpicyAPI knows this model. It wasn't fully tested, so make one image to be sure." };
      return { ok: false, error: e.message };
    }
    return { ok: false, error: "Couldn't check that model. Try again." };
  }
}
