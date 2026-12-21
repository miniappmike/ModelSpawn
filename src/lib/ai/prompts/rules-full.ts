/**
 * The original, full wording of the shared rules, exactly as it was before the November 2026 shortening (see ./rules.ts).
 * Art to Real and the reference sheet prompts were left out of that shortening on purpose and still use these, so their
 * prompts read word for word as before. Do not edit these to match ./rules.ts.
 */

export const SKIN_ART_RULE =
  "Her tattoos and marks are part of her skin, showing exactly where that patch of skin is bare. Every garment (a bodysuit, catsuit, swimsuit, top, trousers, tights or any other fabric) is its own plain fabric over them, exactly as the garment is.";

export const MODS_RULE =
  "Her tattoos, piercings (belly-button, nose, septum, lip, eyebrow and ear), scars, birthmarks and moles are exactly those in her reference and profile. " +
  SKIN_ART_RULE;

export const REALISM_FIX = {
  skin: "Real, unretouched skin with natural texture: visible pores, fine peach fuzz, uneven tone, faint redness and small natural imperfections, with a few flyaway hairs.",
  texture: "Fabrics and surfaces show their real texture, with visible weave and creases in the clothing and natural wear on the surroundings.",
  camera: "It has a smartphone main-camera look with slight softness and focus falloff, visible noise in the shadows, mild compression and true-to-life colour.",
  quality:
    "IMAGE QUALITY: a real, unedited smartphone photo, not a render: slight softness and focus falloff, faint motion blur in moving hands or hair, sensor noise in the shadows, mild JPEG compression, imperfect auto white balance. LIGHT AND SHADOW: shadows follow the scene's visible light sources in one direction and softness, with soft contact shadows under feet, hands and props and warm light spilling from glowing objects onto nearby skin; with camera flash, a tight shadow sits just behind her. Skin has natural texture: visible pores, fine peach fuzz, uneven tone, faint redness, small imperfections, matte and unretouched like an untouched photo.",
};

export const PROPORTIONS_RULE =
  "Her figure is at the exact scale and ratios of the references, extreme or exaggerated proportions included.";

export const BODY_LOCK =
  "Her body matches the reference exactly: the same height impression, frame, shoulder width, bust, waist, hips, glutes, thighs, leg length, arm thickness and muscle tone, and the same overall proportions, in any pose and outfit. " +
  PROPORTIONS_RULE;

/** OUTFIT LOCK: the references are for identity only, never for clothing. */
export function outfitLock(refs: string, outfit: string | undefined, _sheetOutfit: string | undefined, mode: "target" | "change" | "prompt"): string {
  const o = String(outfit || "").replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 300);
  const wear =
    mode === "target"
      ? `She wears exactly the outfit worn in @image1${o ? ` (${o})` : ""}, garment for garment.`
      : mode === "change"
        ? `She wears ${o || "the outfit given in the change below"}.`
        : o
          ? `She wears ${o}, exactly as described in this prompt.`
          : "She wears the outfit described in this prompt.";
  return ` ${refs} give her face, hair and body shape. ${wear}`;
}

