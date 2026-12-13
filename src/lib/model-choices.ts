import { effectiveRole, providerSupports, readRoles } from "@/lib/ai/roles";
import { readQuickModels, switchOptions, type ModelChoices } from "@/lib/quick-models";
import type { AppConfig } from "@/lib/app-config";

/**
 * What a signed-in person's Image and Text model buttons offer. Own keys (Pro with a key): their Settings models first,
 * then the ones they switched on. Tokens: the admin's image model first, then Admin → AI models' extra ones; no text
 * button (the platform's text models are the admin's). Image models only when images are made on the site.
 */
export function modelChoices(a: { prefs: unknown; pro: boolean; hasImageKey: boolean; generation: boolean; config: Pick<AppConfig, "serverImageModel" | "serverImageChoices"> }): ModelChoices {
  const roles = readRoles(a.prefs);
  const quick = readQuickModels(a.prefs);
  const ownImage = a.pro && a.hasImageKey;
  const imageRole = effectiveRole(roles, "image");
  const image = !a.generation
    ? []
    : ownImage
      ? switchOptions(imageRole && providerSupports(imageRole.cfg, "image") ? imageRole.cfg.model : null, quick.image)
      : switchOptions(a.config.serverImageModel, a.config.serverImageChoices);
  const vision = a.pro ? effectiveRole(roles, "vision") : null;
  const text = vision ? switchOptions(vision.cfg.model, quick.text) : [];
  return { image, text, imageSource: ownImage ? "own" : "tokens" };
}
