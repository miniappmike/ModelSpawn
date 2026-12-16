import { z } from "zod";
import { UGC_CAMERAS } from "@/lib/ugc-meta";
import { MAX_SHEET_TATTOOS, TATTOO_PLACE_IDS } from "@/lib/sheet-options";

// Browser-safe: the prompt text itself stays on the server (src/lib/ai/prompts).
export const POSE_MODES = ["keep", "natural", "social"] as const;
export const PROMPT_STYLES = ["full", "narrative", "short"] as const;
export const WARDROBES = ["match", "signature", "extracted"] as const;
export const MAX_VERSIONS = 4;

/**
 * What an Inject prompt carries besides its text, so the server can frame it for the image model. With a target the
 * job is a photo edit: the target photo plus her references, and only the short EDIT line as the change.
 */
export const injectMetaSchema = z.object({
  /** Director: the prompt text is the person's own direction; the server writes the real prompt and never shows it. */
  direct: z.boolean().optional(),
  /** Director: Inject realism (real skin, light, depth). Off leaves fantastical elements as written. On when left out. */
  real: z.boolean().optional(),
  /** The target photo, when it may be sent to the image model (Inject's opt-in "Edit this photo" mode). */
  target: z.string().max(300).optional(),
  /** Director "Edit a photo": the extra uploaded photos come right after the target (@image2...), before her sheets. */
  extrasFirst: z.boolean().optional(),
  /** Also send her X Reference photos (Inject and Direct swap). */
  xref: z.boolean().optional(),
  edit: z.string().max(600).optional(),
  /** Inject: the person edited the written prompt by hand, so Swap into photo sends their text as written. */
  edited: z.boolean().optional(),
  /** Swap into photo's short brief: the camera and the pose read from the target, and that the prompt is that brief. */
  brief: z.boolean().optional(),
  /** The reader's one short paragraph: the scene, her whole body, the camera and the aesthetic. */
  scene: z.string().max(900).optional(),
  camera: z.string().max(400).optional(),
  pose: z.string().max(700).optional(),
  frame: z.string().max(200).optional(),
  outfit: z.string().max(300).optional(),
  clean: z.boolean().optional(),
  chg: z
    .object({ pose: z.boolean().optional(), outfit: z.boolean().optional(), hair: z.boolean().optional(), who: z.string().max(200).optional() })
    .optional(),
  // Likeness fix and face fix: the generated image to repaint (or the first extra path), and what to correct.
  sourceGeneration: z.string().uuid().optional(),
  fixes: z.array(z.string().max(200)).max(8).optional(),
  /** Face fix: also match her hair colour and hairline. */
  matchHair: z.boolean().optional(),
  /** Face fix: a short note from the person. */
  note: z.string().max(160).optional(),
  /** Carousel: who is in the slide; the prompt carries {REF}, {PHOTO} and {EXTRAn} placeholders. */
  person: z.enum(["full", "partial", "none"]).optional(),
  /** Direct swap: which person to replace, and extra direction added when it fits. */
  who: z.string().max(200).optional(),
  extra: z.string().max(2000).optional(),
  /** Edit: which of her references to send after the target (ids from refOptions). */
  refs: z.array(z.string().max(20)).max(12).optional(),
  /** Group photo: the characters in it, in order (2 to 4). The prompt text is the person's creative direction. */
  group: z.array(z.string().uuid()).min(2).max(4).optional(),
  /** UGC: what was read from the product photos, and the one shot to make (see src/lib/ai/prompts/ugc.ts). */
  ugc: z
    .object({
      product: z.string().max(300),
      label: z.string().max(80).optional(),
      worn: z.boolean().optional(),
      action: z.string().min(1).max(220),
      scene: z.string().min(1).max(700),
      outfit: z.string().max(250).optional(),
      frame: z.string().max(200).optional(),
      camera: z.enum(UGC_CAMERAS).optional(),
    })
    .optional(),
  /** Reference sheet: which sheet, whether @image1 is a face sheet (or a face photo), and the outfit and body options. */
  sheet: z
    .object({
      kind: z.enum(["face", "body"]),
      hasSheet: z.boolean().optional(),
      outfit: z.enum(["covered", "bikini", "default", "photo", "custom"]).optional(),
      outfitText: z.string().max(500).optional(),
      gluteSize: z.string().max(20).optional(),
      gluteShape: z.string().max(20).optional(),
      cup: z.string().max(4).optional(),
      blend: z.boolean().optional(),
      tattoos: z.boolean().optional(),
      customTattoos: z
        .array(
          z.object({
            place: z.string().refine((p) => TATTOO_PLACE_IDS.includes(p), "Pick where the tattoo is."),
            side: z.enum(["left", "middle", "right"]).optional(),
            design: z.string().trim().min(1).max(160),
            size: z.enum(["tiny", "small", "medium", "large"]).optional(),
            ink: z.enum(["black", "grey", "color"]).optional(),
            photo: z.boolean().optional(),
          }),
        )
        .max(MAX_SHEET_TATTOOS)
        .optional(),
    })
    .optional(),
});
export type InjectMeta = z.infer<typeof injectMetaSchema>;
/** What a likeness fix or face fix carries (the same schema; the job builder reads only its own fields). */
export type FixMeta = Pick<InjectMeta, "sourceGeneration" | "fixes" | "matchHair" | "note" | "frame" | "outfit">;

/** The Inject options as the browser sends them (artifact readOpts). */
export const injectOptionsSchema = z.object({
  mode: z.enum(["ref", "text"]).default("ref"),
  len: z.enum(PROMPT_STYLES).default("full"),
  ward: z.enum(WARDROBES).default("match"),
  who: z.string().trim().max(200).default(""),
  extra: z.string().trim().max(2000).default(""),
  tag: z.string().trim().max(40).default("@image1"),
  exText: z.string().trim().max(2000).default(""),
  poseMode: z.enum(POSE_MODES).default("keep"),
  count: z.coerce.number().int().min(1).max(MAX_VERSIONS).default(1),
  recolor: z.boolean().default(false),
  hair: z.boolean().default(false),
  newOutfit: z.boolean().default(false),
  /** Also send her reference photos to the prompt writer (costs more). */
  withRefs: z.boolean().default(false),
  /** The targets were cleaned of overlays: the prompt and the image job leave them out. */
  clean: z.boolean().default(false),
  /** Swap into photo: write only the short brief (camera and pose) for the lean swap recipe, not a whole scene. */
  swap: z.boolean().default(false),
});
export type InjectOptionsInput = z.input<typeof injectOptionsSchema>;
export const INJECT_DEFAULTS = injectOptionsSchema.parse({});

/**
 * Recreate or Edit, kept in the browser. Recreate (the default) never sends the target photo to the image model: it only
 * guides the prompt writer, and the image is made new from her references. Edit is opt-in, for photos the person has the
 * rights to. A new key, so everyone starts on Recreate (the old setting defaulted to Edit).
 */
export const EDIT_TARGET_KEY = "ms.editTarget.v2";
export function readEditTarget(): boolean {
  try {
    return localStorage.getItem(EDIT_TARGET_KEY) === "1";
  } catch {
    return false;
  }
}
export function writeEditTarget(on: boolean) {
  try {
    localStorage.setItem(EDIT_TARGET_KEY, on ? "1" : "0");
  } catch {
    // Private windows can refuse storage; the setting then lasts for this page only.
  }
}

/** The meta a saved Inject prompt runs with: the target is sent only in Edit this photo mode (Recreate is the default). */
export const metaForRun = (meta: InjectMeta, target: string | null, editTarget: boolean): InjectMeta => {
  const { target: _t, ...rest } = meta;
  return editTarget && target ? { ...rest, target } : rest;
};
