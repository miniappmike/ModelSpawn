/**
 * Variants (artifact A11) and the carousel creative director (A20, A20b), word for word. ModelSpawn additions, marked
 * where they are: her sheets can be two images (face and body), the person may add up to 2 extra images for the vibe or
 * outfit, and the carousel's nudity sentence is left out (no app-level screening).
 */
import { ANATOMY_WRITER, asksMakeup, fence, joinTags } from "./rules";
import { identityBlock, paragraphs, refRoles, sentences } from "./lean";
import { harness } from "./harness";
import type { Anchors } from "./identity";
import type { CarouselTypeId, SlidePerson, SpiceLevel, VariantDimId } from "@/lib/variants-meta";

const DIM_TEXT: Record<VariantDimId, string> = {
  pose: "pose",
  angle: "camera angle",
  expression: "expression",
  hair: "hairstyle",
  scene: "scene and location",
  colours: "outfit colours",
  outfit: "wardrobe swap to a completely different outfit",
  light: "light or time of day",
};
export const dimText = (ids: VariantDimId[]) => ids.map((id) => DIM_TEXT[id]).filter(Boolean);

/** How the images are tagged for a variant edit: her references first, then the photo, then any extras. */
export interface VariantTags {
  /** Her reference tags joined ("@image1" or "@image1 and @image2"); empty with no character. */
  ref: string;
  refCount: number;
  /** "character reference sheet", "character reference sheets", "character reference photo". */
  refKind: string;
  photo: string;
  extras: string[];
}

export function variantTags(refCount: number, isSheet: boolean, extraCount: number): VariantTags {
  const refs = Array.from({ length: refCount }, (_, i) => "@image" + (i + 1));
  const photo = "@image" + (refCount + 1);
  return {
    ref: joinTags(refs),
    refCount,
    refKind: `character reference ${isSheet ? "sheet" : "photo"}${refCount > 1 ? "s" : ""}`,
    photo,
    extras: Array.from({ length: extraCount }, (_, i) => "@image" + (refCount + 2 + i)),
  };
}

export interface VariantPromptInput {
  n: number;
  dims: string[];
  /** With a character: her tags; without one, null. */
  vt: VariantTags | null;
  traits: string;
  /** Her sheet's placeholder outfit, to keep out. */
  so: string;
  recent: string[];
  inspo: string[];
  hairExamples: string[];
  /** Her real hair from her face sheet (shade, length, cut, texture), so hairstyle edits keep her true length. */
  hair?: string;
  extra: string;
  /** Without a character: the tags of the extra images (they follow the photo, @image2 onwards). */
  extraTags?: string[];
  /** No outfit or colour change is on: the writer describes the outfit once and every edit carries it word for word. */
  lockOutfit?: boolean;
  /** With the outfit locked and "Outfit colours" on: the one palette every edit's outfit is recoloured with. */
  palette?: string;
  /** The spice slider, 1 to 4 (sets the tone of poses and expressions); none means no steer. */
  spice?: SpiceLevel;
}

/**
 * Variants keep one outfit across the whole set unless a different outfit is asked for. With "Outfit colours" on, the
 * outfit is recoloured once (one palette for the set) and that recoloured outfit is the one every edit keeps. Colours
 * alone would make every edit the same, so then each edit recolours on its own as before.
 */
export const locksOutfit = (dims: string[]) => !dims.includes("outfit") && dims.some((d) => d !== "colours");

/** Artifact writeVariants prompt. */
export function variantPrompt(o: VariantPromptInput): string {
  const { n, dims, vt, extra } = o;
  const two = !!vt;
  const isAre = vt && vt.refCount > 1 ? "are" : "is";
  return `TASK: The attached image is a finished photo from an AI image generator. Write ${n} short EDIT prompts the user will paste into their generator's edit mode, with this same image loaded${two ? ` as ${vt.photo} and the ${vt.refKind} loaded as ${vt.ref}` : ""}, to get new takes on it.
${two ? `IMAGE TAGS (use exactly these, never swap them): ${vt.ref} ${isAre} the ${vt.refKind}, the identity source of truth for the face, hair and body. ${vt.photo} is the photo being edited (the attached image). Every edit changes ${vt.photo} and keeps the person identical to ${vt.ref}. Never call the photo ${vt.ref} or the reference ${vt.photo}, and never describe the layout, grid, panels or grey background of the reference.` : ""}

Each edit keeps EVERYTHING the same (the same person and face, hair, body, makeup, nail polish, outfit, accessories, overall style, colour grade, light quality, camera look and realism) except what that edit changes. Things that may change: ${dims.join(", ")}. Each edit changes one or two of these, and together the ${n} edits should cover them with variety.
The photo tells the image model who she is, what she wears and how the shot looks and feels (aesthetic, colour grade, light, camera look). It is NOT a layout to copy. Whatever an edit changes must be so clear that the result is never mistaken for the original photo or for another edit: the new pose, framing or expression comes from the edit's words, and the model must follow them closely.
${o.spice ? `${spiceBrief(o.spice)}\nApply this spice level only to what may change above (pose, expression and so on): never change anything that is not in that list.\n` : ""}${o.traits ? `The person is this character; restate their 3 to 5 most recognisable traits that are visible in this image (skip any that are out of frame or hidden) in each edit so the face does not drift: ${fence(o.traits)}` : ""}
RULES
- ${two ? `Start every edit with "Edit ${vt.photo}. Keep the person exactly as she looks in ${vt.ref}: same face, features, skin, hair, body shape and proportions. Keep the outfit and photo style of ${vt.photo}." then the change.` : 'Start every edit with "Keep the same person, outfit and photo style." then the change.'}
- Read the image's vibe (setting, props, mood, camera position) so each change fits it. ${posesLine(o.spice, "Poses are fresh", "eye-catching social media poses: confident, playful or candid")}, and physically plausible. Describe a new pose limb by limb with left and right, plus expression and gaze. ${ANATOMY_WRITER}
- ${POSE_DIRECTION}
- Put the change first and make it concrete: right after the opening line, state it in one specific sentence that says it replaces the photo's (for a pose: "Her pose is completely different from the photo: ..." naming where her torso, both arms, both legs, head and gaze go; for an angle: the exact camera position, height and framing). Never write a change so small that the result could pass for the original, such as a slight head tilt, a shifted hand or a slightly different smile: those are not a new pose or expression.
- No two edits in the set share a pose, camera position or framing. They read as different frames from one photoshoot, and a pose or angle edit never repeats the photo's own pose or framing.
- A camera angle change names the new position and framing (for example low angle from hip height, high angle from above, profile from the left, tighter head-and-shoulders crop, wider full-body shot).
- SCENE READ FIRST: before the edits, fill in "scene" from what you actually see in the image, each as a short phrase of at most 25 words: "light" (every visible source, its direction, and whether it is flash or ambient), "shadows" (which way they fall, how long and how soft, and what they land on), "glow" (any glowing object tinting nearby skin or surfaces, or "none") and "risk" (the one or two things in THIS photo that would look fake if the image model got them wrong, for example contact shadows on steps or flash falloff). Then each edit says in one short clause how that light and those shadows apply to her NEW pose or position (for example the shadow now falls to the right across the step), unless the edit changes the light itself. Say nothing about light or shadow that the image does not show.
- A scene change keeps the same light quality, colour grade and camera style in the new place. It moves her there for real: right after the opening line write "She is now in <the place>, which replaces the photo's background entirely:" and name 3 or 4 concrete things that make the place unmistakable (for a bedroom, for example: an unmade bed with rumpled white sheets, a headboard, a bedside lamp, sheer curtains), then a pose that uses that place (sitting on, leaning on or lying across something that is there).
- When the user's creative direction names a place or setting (a bedroom, a beach, a car), the edits go there even if scene is not in the list of things that may change (this overrides that list), and each of those edits lists "scene" in its "changes".
- Each "label" names what really changes, in plain words. It names a place only when that edit moves her there; a figure of speech that sounds like a place (such as "bedroom eyes") is only for an edit that moves her there too, otherwise write "sultry gaze" or similar.
- An outfit colour change keeps every garment and only names the new colours.
- A different-outfit change replaces all the clothing with a completely new outfit that keeps the image's vibe, aesthetic, colour story and level of dressiness and makes sense for the scene; it overrides "keep the outfit" for that edit. Name every garment with its type, fabric, fit and colour, plus shoes if in frame; real brands are fine where they fit. Every different-outfit edit uses a different outfit.
${o.hair && dims.some((d) => /hair/.test(d)) ? `- HER REAL HAIR (from her ${vt ? vt.refKind : "face sheet"}): ${fence(o.hair)}. Every hairstyle edit works within that exact length and texture: the photo may show it pulled up, tucked or styled, so the sheet decides the length, not the photo. Choose only styles her length really allows, and never cut, shorten, lengthen or add extensions: no bob, lob or pixie, and no longer or thicker hair than she has. Colour stays the same.\n` : ""}- A hairstyle change restyles the hair only (for example ${o.hairExamples.join("; ")}) and keeps the exact hair colour, length, texture, highlights and face. If the hair is too short for a style, pick one that suits its length. Every hairstyle edit uses a different style.
${two ? `- ${vt.ref} shows her in a plain placeholder outfit${o.so ? ` (${o.so})` : ""}. Never describe or reuse it: the outfit always comes from ${vt.photo}, or from the new outfit a different-outfit edit describes.\n` : ""}- The body never changes: keep her exact build and proportions (shoulders, bust, waist, hips, glutes, legs, height) in every edit, including pose and angle changes; never slim, enlarge or idealise her.
- MAKEUP AND NAILS STAY EXACTLY AS IN THE PHOTO in every edit, including expression, hairstyle, scene, light and outfit changes: the same eyeshadow, eyeliner, lashes, brows, blush, contour, lip colour and finish, and the same nails. Her nails come only from the photo, never from the ${two ? "reference" : "other images"}. In "nails", describe her nails once as the photo shows them, in at most 15 words: polish colour and finish (or bare natural nails), length and shape (for example "glossy cherry-red polish, short almond nails"); leave it empty when her hands are out of frame.${extra && asksNails(extra) ? " The user's creative direction below describes her nails: write that nails look in \"nails\" instead, in the direction's own words with any detail it gives, and every edit uses it." : ""} The app adds "nails" word for word to every edit, so all edits show the same nails. If she wears makeup, briefly name it in each edit as something to keep (for example "keep her winged black liner, brown smoky lids and nude matte lips"). Never remove, lighten or change it${extra && asksMakeup(extra) ? ", except exactly as the user's creative direction below asks" : ""}.
- Tattoos are skin, never clothing: a tattoo shows only where its spot is bare skin. If an edit's outfit covers it, it stays hidden under the fabric and is never printed or drawn on the clothes.
- Each edit is 2 to 4 sentences, plain prose. Always describe the person as an adult. Never use "photorealistic", "8k" or similar filler.
- ${positiveOnly()}
${o.recent.length ? `- Avoid these recently used poses: ${o.recent.join("; ")}.\n` : ""}- For pose inspiration only, never copy, and only where it fits the place she is in: ${o.inspo.join("; ")}.
${o.lockOutfit ? `- OUTFIT LOCK: no edit changes the clothing${o.palette ? `, and no edit changes its colours on its own` : ""}. In "outfit", describe the outfit in the image once, garment by garment, in at most 60 words: every garment, shoe and accessory with its type, colour, fabric, finish and fit (for example "a glossy black vinyl high-waisted mini skirt, long red patent leather opera gloves above the elbow, red patent platform lace-up ankle boots with stiletto heels"). Name only what is visible.${o.palette ? ` Recolour it with this palette first: ${o.palette}. Keep every garment's type, cut, fabric, finish and fit, give each one a colour from the palette, and write the new colours into the description (the original colours never appear in it).` : ""} The app adds this exact description to every edit, so the edits themselves do not describe the outfit.\n` : ""}${extrasLine(vt ? vt.extras : (o.extraTags ?? []))}${extra ? `- Creative direction from the user, only as it applies to the image: <<<${fence(extra)}>>>\n` : ""}
Reply with only JSON: {"scene": {"light": "...", "shadows": "...", "glow": "...", "risk": "..."}, "nails": "her nails as the photo shows them, or empty", ${o.lockOutfit ? '"outfit": "the outfit in the image, garment by garment", ' : ""}"variants": [{"label": "2 to 4 word name, e.g. Low angle laugh", "changes": "pose, angle", "prompt": "the edit prompt"}]}`;
}

// ModelSpawn addition: the person's extra images (vibe, outfit) follow the photo, in this order, in their generator.
function extrasLine(tags: string[]) {
  if (!tags.length) return "";
  const them = tags.length > 1 ? "them" : "it";
  return `- The user also attached ${joinTags(tags)} after the photo, as extra image${tags.length > 1 ? "s" : ""} showing the vibe, an outfit or styling they want. Use ${them} where it fits the creative direction, and name ${them} by tag in any edit that uses ${them}.\n`;
}

/** Artifact post-processing of each variant: harness, the opener, the reference outfit guard and the makeup rule. */
export function finishVariant(prompt: string, vt: VariantTags | null, so: string, extra: string, outfit = "", recoloured = false, dims: string[] = [], scene = "", hair = "", nails = ""): string {
  // The text rule is added below in positive words (TEXT_SHORT ends on a negative).
  let t = harness(prompt, { realism: false, text: false }).text;
  if (!/gibberish|garbled|legible/i.test(t)) t = t.replace(/\s*$/, " ") + TEXT_KEEP;
  if (vt && !(t.includes(vt.ref) && t.includes(vt.photo)))
    t = `Edit ${vt.photo}. Keep the person exactly as she looks in ${vt.ref}: same face, features, skin, hair, body shape and proportions. ` + t;
  // The change is the point: without this the model tends to hand back the photo with tiny differences.
  const moves = ["pose", "angle", "expression", "scene", "light"].filter((d) => dims.includes(d));
  if (moves.length)
    t = t.replace(/\s*$/, " ") + `FOLLOW THE CHANGE ABOVE CLOSELY: it must be clearly visible. Keep her look, outfit and the photo's aesthetic, and take the new ${[dims.includes("pose") && "pose", dims.includes("angle") && "framing and camera position", dims.includes("expression") && "expression", dims.includes("scene") && "setting", dims.includes("light") && "lighting"].filter(Boolean).join(", ")} from the change, in place of ${vt ? vt.photo : "the photo"}'s.`;
  // Hairstyle edits keep her real length from the sheet, word for word, not whatever length the photo happens to show.
  if (hair && dims.includes("hair")) t = t.replace(/\s*$/, " ") + `Her real hair is ${fence(hair).replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 160)}: the new style is how this same hair is worn, at the same length, cut and thickness.`;
  // The photo's own light, as the writer read it, in every edit that doesn't change the light (the same way the outfit is carried).
  if (scene && !dims.includes("light") && !dims.includes("scene")) t = t.replace(/\s*$/, " ") + `LIGHT FROM THE PHOTO (keep): ${scene}`;
  // The same outfit, word for word, in every edit of the set.
  if (outfit) t = t.replace(/\s*$/, " ") + outfitKeep(outfit, vt ? vt.photo : "the photo being edited", recoloured);
  // Every line the app adds here is worded positively (owner: her sheets and the photo are already attached, so the
  // image model gets no negative prompts from a variant).
  if (vt) t = t.replace(/\s*$/, " ") + `Her outfit, makeup and nails come from ${vt.photo}, or from the new outfit this edit describes; from ${vt.ref} she takes only her face, hair, skin and body.`;
  if (!asksMakeup(extra) && !/MAKEUP STAYS/.test(t)) t = t.replace(/\s*$/, " ") + makeupKeep(vt ? vt.photo : "the photo being edited", !nails);
  // One nails look, word for word in every edit (owner: nails come only from the photo, never her sheets; a nails look
  // in the creative direction replaces the photo's, and the writer puts that one in "nails" instead).
  if (nails) t = t.replace(/\s*$/, " ") + nailsKeep(nails, vt ? vt.photo : "the photo being edited", asksNails(extra));
  // ModelSpawn's standing rule: every prompt carries the realism line (the artifact relied on "keep the realism").
  // An edit keeps the photo's own look, so it gets the keep line, not the new-photo camera line.
  if (!/IMAGE LOOK:/.test(t)) t = t.replace(/\s*$/, " ") + variantKeep(vt ? vt.photo : "the photo", dims.includes("scene") || dims.includes("light"));
  return t;
}

/** The makeup line of a variant or slide, positively worded. */
export const makeupKeep = (img: string, withNails = true) =>
  `MAKEUP STAYS: she wears exactly the makeup${withNails ? " and nail polish" : ""} of ${img} (eyes, brows, blush, contour, lips).`;

/**
 * Moments' image-quality line, positively worded (REALISM_FIX.quality ends on "No smoothing, no glossy..."). Slides
 * without her stop before the skin sentence.
 */
export const SLIDE_QUALITY =
  "IMAGE QUALITY: a real, unedited photo from an early-to-mid 2000s digital camera: CCD colour, slight softness, sensor grain in the shadows, mild JPEG compression, imperfect white balance and natural depth. LIGHT AND SHADOW: shadows follow the scene's light sources in one direction, with soft contact shadows under feet, hands and props.";
export const SLIDE_SKIN = "Skin has real, natural texture, with visible pores, fine peach fuzz and small imperfections, like an untouched photo.";
/** How the writer opens a slide without her; the app takes it off and says it in the head instead. */
export const EMPTY_SCENE = "Only the place and its objects are in the frame.";
const EMPTY_OPENER = /^\s*(?:No people in the frame|Only the place and its objects are in the frame)\.\s*/i;

/** The lettering line of a variant, positively worded. */
export const TEXT_KEEP = "Any lettering and brand logos are clean, accurate, legible and correctly spelled (clear print or neat cursive).";

/** The realism line of a variant, positively worded: the photo's own look, with real skin texture. */
export const variantKeep = (photo: string, newPlace = false) =>
  newPlace
    ? `IMAGE LOOK: the same colour grade, grain and image quality as ${photo}, with real, natural skin texture showing pores and small imperfections.`
    : `IMAGE LOOK: the same light, shadows, grain and image quality as ${photo}, with real, natural skin texture showing pores and small imperfections.`;

/** Her nails as the writer read them from the photo (empty when it couldn't see them). */
export function nailsText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const v = fence(raw).replace(/\s+/g, " ").trim().replace(/[.;]+$/, "").slice(0, 120);
  return /^(none|n\/a|no|not visible|hidden|out of frame|unknown)?$/i.test(v) ? "" : v;
}
/** The nails line every variant of a set carries, positively worded. */
export const nailsKeep = (nails: string, photo: string, fromDirection = false) =>
  fromDirection
    ? `NAILS: on every visible finger her nails are ${nails}.`
    : `NAILS STAY: on every visible finger her nails are ${nails}, exactly as in ${photo}.`;
/** The person's creative direction asks for different nails. */
export const asksNails = (extra: string) => /\b(nails?|manicure|polish)\b/i.test(extra);

/**
 * How the writer directs a new pose, like a photographer directing a real model. The owner saw stiff, generic poses
 * (both palms pressed flat against a hedge): this asks for a motivated pose with weight, hips, shoulders and hands.
 */
export const POSE_DIRECTION =
  "POSE DIRECTION: direct every new pose the way a photographer directs a real model. It is a natural action or resting position a person would really take in THIS place, with a reason: leaning on something sturdy that is there, sitting on something that is there, walking, adjusting her hair, a strap or her sunglasses, holding a prop. Spell out where her weight sits (which leg, or what she sits or leans on), which way her hips and shoulders face the camera, the curve of her spine, what each hand is doing and what it touches, the bend of each knee and where each foot is, then her head tilt, expression and exactly where she looks. Hands stay relaxed, fingers softly curved, holding, resting or brushing something; they touch only what a person would really touch there (a railing, a wall corner, a chair back, a doorframe, her own hair, neck, hip, thigh or clothes), while plants, hedges, glass and backdrops stay behind her, never pressed or grabbed with flat palms. Keep it asymmetric and relaxed: one shoulder lower, one knee bent, each arm doing something different. Use only furniture and props that are in the photo, unless the edit moves her to a new place.";

/** The writer's scene read, boiled down to one short line that every edit of the set carries (empty when it read nothing). */
export function sceneLine(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "";
  const r = raw as Record<string, unknown>;
  const part = (k: string, label: string) => {
    const v = typeof r[k] === "string" ? fence(r[k] as string).replace(/\s+/g, " ").trim().replace(/[.;]+$/, "").slice(0, 110) : "";
    return v && !/^(none|n\/a|no)$/i.test(v) ? `${label}: ${v}.` : "";
  };
  return [part("light", "Light"), part("shadows", "Shadows"), part("glow", "Glow")].filter(Boolean).join(" ").slice(0, 330);
}

/** The outfit line every variant of a set carries when no edit changes the clothes. */
export function outfitKeep(outfit: string, photo: string, recoloured = false): string {
  const o = fence(String(outfit)).replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 400);
  return recoloured
    ? `SAME OUTFIT, NEW COLOURS: she wears the outfit from ${photo} recoloured exactly like this: ${o}. Every garment keeps its type, cut, fabric and fit and takes these colours.`
    : `SAME OUTFIT: she wears exactly the outfit from ${photo}, in its own colours: ${o}.`;
}

// ---------- carousel ----------

const CAR_TYPES: [CarouselTypeId, string, string][] = [
  ['pose','Pose & angle','her in the same scene with a clearly different pose AND a different camera angle or distance from the cover (for example standing mirror selfie on the cover, so here a seated candid from a low angle, or a close-up over-the-shoulder shot), never a near-copy of the cover'],
  ['model_alt','Her, new spot','her somewhere else nearby that fits the same day (another corner of the place, the walk there, a car, a mirror, a café), in the same outfit'],
  ['detail','Outfit detail','a tight crop on part of her: torso and outfit, a hand holding the bag, legs and shoes, or jewellery, with her face out of frame or cropped'],
  ['flatlay','Flat lay','her outfit pieces and accessories from the image laid out on a surface from the scene, shot from above like a getting-ready shot'],
  ['object','Object close-up','a close-up of one object seen in the image (bag, shoes, flowers, camera, drink, book), styled where it would sit in the scene'],
  ['environment','The place','the place with no person in it: the room, the view, the table, the light falling across the space'],
  ['food','Food or drink','food or a drink that fits the place, time of day and aesthetic, shot casually like a phone photo'],
  ['ambient','Artsy shot','an artsy camera-quality shot around the scene: light through blinds, reflections, shadows, motion blur, flash at night or a texture detail']];

export interface CarouselPromptInput {
  n: number;
  types: CarouselTypeId[];
  hasCharacter: boolean;
  traits: string;
  extra: string;
  /** ModelSpawn addition: how many extra images the person attached after the cover. */
  extraCount: number;
  /**
   * ModelSpawn addition (Write only): the person's creative direction leads the plan instead of being a side note.
   * It overrides the default ideas and slide-type descriptions, never the identity, realism or text rules.
   */
  directionFirst?: boolean;
  /** ModelSpawn addition: poses used recently, to avoid, and a fresh handful of ideas, as Inject and Edits get. */
  recent?: string[];
  inspo?: string[];
  /** ModelSpawn addition: the spice slider, 1 to 4, which sets the set's tone. */
  spice?: SpiceLevel;
}

/** ModelSpawn addition: what each step of the spice slider asks of the set (1 and 2 are nearly the same; 2 still flatters). */
export function spiceBrief(spice: SpiceLevel | undefined): string {
  switch (spice) {
    case 1:
      return "SPICE 1 of 4, Normal: everyday, natural, candid shots, the way a real person posts. Relaxed, genuine poses and expressions; nothing posed for allure.";
    case 2:
      return "SPICE 2 of 4, Mild: natural and candid like everyday posts, but still made to look attractive: flattering angles and light, a confident posture, a warm smile or a light flirty glance at most.";
    case 3:
      return "SPICE 3 of 4, Teasing: build every shot around a teaser angle and pose, and write it in teasing language: a look back over her shoulder, an arched back, hips turned to the camera, a low or high angle that shows off her figure, a hand toying with a strap or hem, a lip bite or a knowing smirk, framing that hints at more than it shows.";
    case 4:
      return 'SPICE 4 of 4, Spicy: these are subscriber teasers. Write every shot in provocative, seductive adult language, the way a creator captions a teaser: sultry, sensual and suggestive, a sultry, heavy-lidded gaze straight into the camera, a personal "just for you" feel, poses that show off her figure and fit the place she is in (arched back, lying back across a bed or sofa where there is one, on her knees, looking back over her shoulder), and lingerie, bodysuits, swimwear or revealing outfits wherever the outfit may change.';
    default:
      return "";
  }
}

/** The pose rule line for a spice level (3 and 4 tease). */
function posesLine(spice: SpiceLevel | undefined, lead: string, plain: string): string {
  if (spice === 4) return `${lead}, seductive and provocative as the spice level above calls for`;
  if (spice === 3) return `${lead}, flirtatious and teasing as the spice level above calls for`;
  if (spice === 2) return `${lead}, natural and flattering: confident, candid and attractive`;
  return `${lead}, ${plain}`;
}

/**
 * ModelSpawn addition: the image model already gets her face sheet, body sheet and the photo, so the prompts it reads
 * say what to show, never what to avoid.
 */
const positiveOnly = (except = "") =>
  `POSITIVE WORDING ONLY in the prompts you write: describe what the image shows, never what to avoid. No negative prompts or exclusion lists (no "no ...", "never ...", "avoid ...", "without ...", "do not ..."${except}): her face and body reference sheets and the photo already show the image model who she is and how the shot looks.`;

/** Write only: the creative direction as the brief every slide is built around. */
export const directionBrief = (extra: string) => `
THE USER'S CREATIVE DIRECTION COMES FIRST. This is the brief for the whole set: <<<${fence(extra)}>>>
- Build every slide around it. Wherever it speaks to the setting, location, poses, outfit, styling, props, mood, light, time of day, colour story or story of the set, it decides, and it overrides the default ideas and the slide-type descriptions below (for example, if it asks for a new place, the slides move there instead of staying in the cover's place).
- Each slide's prompt must visibly carry it out: name the specific details it asks for in the prompt itself, not just the general mood, and spread its ideas across the set so every slide shows a different part of it.
- It never overrides who she is (her face, body, skin and marks from the reference), the realism rules, the text rules or the adult-only rule.
`;

/** Artifact writeCarousel prompt (the nudity sentence left out). Slides use {REF}, {PHOTO} and {EXTRA1}... placeholders. */
export function carouselPrompt(o: CarouselPromptInput): string {
  const { n, extra } = o;
  const c = o.hasCharacter;
  const allowed = CAR_TYPES.filter(([k]) => o.types.includes(k));
  const guide = allowed.map(([k, , d]) => `- ${k}: ${d}`).join("\n");
  const herTypes = allowed.filter(([k]) => k === "pose" || k === "model_alt").map(([k]) => k);
  const extraNames = Array.from({ length: o.extraCount }, (_, i) => `{EXTRA${i + 1}}`);
  return `TASK: You are the creative director for an Instagram carousel post. The attached image is a finished photo of ${c ? "the character" : "the creator"}, and it is the COVER, slide 1, already done. Plan ${n} NEW slide${n > 1 ? "s" : ""} (slides 2 to ${n + 1}) that follow the cover and grow the post into a set people stop scrolling for. Every slide must feel shot the same day by the same person, in the same place and aesthetic: the same colour grade, light quality and time of day, camera look and mood. Study the image closely first: the setting, props and objects, outfit pieces and accessories, any food or drink, textures and the overall vibe.
${o.spice ? `${spiceBrief(o.spice)}\n` : ""}${o.directionFirst && extra ? directionBrief(extra) : ""}
SLIDES
- Never recreate the cover. No new slide may repeat the cover's pose, camera angle, distance and framing together; a slide with her must change at least the pose and the camera angle or distance clearly, or move her somewhere new.
- Choose only from the types below.${herTypes.length ? ` At least one new slide shows her fully (type ${herTypes.join(" or ")}, person "full").` : ""}${n > 1 ? ` Do not repeat a type back to back, use ${Math.min(n, allowed.length, 3) > 1 ? `at least ${Math.min(n, allowed.length, 3)} different types` : "the type given"}, and make every slide clearly different from the cover and from each other in framing and subject. Order the slides for the best swipe flow after the cover.` : ""}
TYPES
${guide}

RULES
- Write each slide as an image-generation prompt of 3 to 6 sentences of plain prose for an edit model. The model receives {PHOTO}, the source photo, and ${c ? "{REF}, her identity reference" : "no other image"}. Use the placeholders exactly as written.
- Slides with her (pose, model_alt, detail): say she is the same woman as in ${c ? "{REF}" : "{PHOTO}"}, keep her outfit, hair and accessories from {PHOTO}, describe the new pose limb by limb with left and right, and name the new camera position and framing (for example low angle from hip height, high angle from above, side profile from the left, tight close-up, wide full-body from across the room). A detail slide keeps her face out of frame or cropped (person "partial").
- Slides without her (flatlay, object, environment, food, ambient): start with "${EMPTY_SCENE}" and use {PHOTO} only as the reference for the place, objects, colour grade, light and camera look (person "none").
- Name the camera and framing for each slide (phone main camera, 0.5x wide, close-up, top-down, mirror, flash at night) and the light with its source and direction, plus which way the shadows fall and, if something glows, that it tints the nearby skin and surfaces. Describe only light the scene would really have. Real, unretouched social-media phone-photo quality, never glossy or CGI.
- Real brands and logos seen in the image stay accurate and named (for example a black quilted Chanel flap bag with the gold CC turn-lock). Quote any readable text exactly; never invent gibberish lettering.
- ${posesLine(o.spice, "Poses are confident", "natural or candid")}. Always an adult woman.
- ${positiveOnly()}
- ${ANATOMY_WRITER}
- VARIETY: every slide with her uses a clearly different body position from the cover and from each other (mix standing, sitting, lying down, kneeling, leaning, walking, crouching, from behind), with a different camera height and distance each time. Avoid the default poses every set falls back on (hand on hip facing the camera, one hand in the hair, the plain mirror selfie) unless the creative direction asks for them.
${o.recent?.length ? `- Avoid these recently used poses: ${o.recent.join("; ")}.\n` : ""}${o.inspo?.length ? `- For pose inspiration only, never copy: ${o.inspo.join("; ")}.\n` : ""}${extraNames.length ? `- The next attached image${extraNames.length > 1 ? "s are" : " is"} extra from the user, showing the vibe, an outfit or styling they want; the edit model receives ${extraNames.length > 1 ? "them" : "it"} as ${joinTags(extraNames)}. Use ${extraNames.length > 1 ? "them" : "it"} where it fits the creative direction, by placeholder.\n` : ""}${c ? `- Her recognisable traits, only where visible: ${fence(o.traits)}\n` : ""}${extra && !o.directionFirst ? `- Creative direction from the user, only as it applies to the image: <<<${fence(extra)}>>>\n` : ""}${extra && o.directionFirst ? "- Before you reply, check every slide against the user's creative direction above and rewrite any slide that does not clearly carry it out.\n" : ""}
Reply with only JSON: {"theme": "one short line naming the carousel's aesthetic", "slides": [{"type": "pose", "label": "2 to 4 word name", "person": "full", "pose": "her pose in at most 12 words, empty when she is not in it", "prompt": "..."}]}`;
}

export interface Slide {
  type: CarouselTypeId;
  label: string;
  person: SlidePerson;
  /** With {REF}, {PHOTO} and {EXTRAn} placeholders. */
  prompt: string;
  /** ModelSpawn addition: her pose in a few words, remembered so later sets avoid it. */
  pose?: string;
}

const CAR_NAME: Record<string, string> = { model: "Pose & angle", pose: "Pose & angle", model_alt: "Her, new spot", detail: "Outfit detail", flatlay: "Flat lay", object: "Object close-up", environment: "The place", food: "Food or drink", ambient: "Artsy shot" };

/** Reads the plan (artifact writeCarousel parsing). */
export function parseCarousel(raw: unknown, n: number): { theme: string; slides: Slide[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as { slides?: unknown; theme?: unknown };
  const slides = (Array.isArray(r.slides) ? r.slides : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof x.prompt === "string" && !!x.prompt.trim())
    .slice(0, n)
    .map((x) => {
      const type = String(x.type ?? "");
      return {
        type: (CAR_NAME[type] ? (type === "model" ? "pose" : type) : "pose") as CarouselTypeId,
        label: String(x.label || CAR_NAME[type] || "Slide").slice(0, 40),
        person: (["full", "partial", "none"].includes(x.person as string)
          ? x.person
          : ["model", "pose", "model_alt"].includes(type)
            ? "full"
            : type === "detail"
              ? "partial"
              : "none") as SlidePerson,
        prompt: harness(String(x.prompt), { realism: false, text: false }).text,
        ...(typeof x.pose === "string" && x.pose.trim() ? { pose: x.pose.trim().slice(0, 100) } : {}),
      };
    });
  if (!slides.length) throw new Error("The model did not plan any slides. Try again.");
  return { theme: typeof r.theme === "string" ? r.theme.slice(0, 140) : "", slides };
}

/**
 * The slide as the person copies it (artifact copyOf): her references first (face sheet @image1, body sheet @image2),
 * then the photo, then any extras. ModelSpawn change: the order is the same on every slide, including slides without
 * her, so the images are attached in one fixed order; the artifact tagged a single reference and dropped it on those.
 */
export function slideCopyText(s: Pick<Slide, "prompt" | "person">, refCount: number): string {
  const refs = Array.from({ length: refCount }, (_, i) => "@image" + (i + 1));
  const photoN = refCount + 1;
  return s.prompt
    .replace(/\{REF\}/g, refs.length ? joinTags(refs) : "@image" + photoN)
    .replace(/\{PHOTO\}/g, "@image" + photoN)
    .replace(/\{EXTRA(\d)\}/g, (_m, d) => "@image" + (photoN + Number(d)));
}

/** A slide without her, when her references still lead the image order: they are attached but not used. */
export function unusedRefsNote(refCount: number): string {
  if (!refCount) return "";
  const refs = joinTags(Array.from({ length: refCount }, (_, i) => "@image" + (i + 1)));
  return `${refs} ${refCount > 1 ? "are her reference sheets" : "is her reference"}, attached only to keep the image order; this shot shows only the place and its objects. `;
}

/** Artifact carJob: the head for who is in the slide, the slide, then quality and the rules. */
export function carouselSlidePrompt(
  slide: { person: SlidePerson; prompt: string },
  refs: { roles: string[]; anchors: Anchors | null },
  extraCount: number,
): string {
  const withHer = slide.person !== "none";
  const rt = refs.roles.map((_, k) => "@image" + (k + 1));
  const pt = "@image" + (rt.length + 1);
  const R = rt.length ? joinTags(rt) : pt;
  const t = String(slide.prompt)
    .replace(/\{REF\}/g, R)
    .replace(/\{PHOTO\}/g, pt)
    .replace(/\{EXTRA(\d)\}/g, (_m, d) => (Number(d) >= 1 && Number(d) <= extraCount ? "@image" + (rt.length + 1 + Number(d)) : pt));
  let head: string;
  if (withHer && rt.length) {
    const kinds = refs.roles.map((r) => (/face/i.test(r) ? "faces" : /body|sheet/i.test(r) ? "body" : "photo"));
    const block = identityBlock(refs.anchors, slide.person === "partial" ? "shoulders, arms, waist, hips, glutes, thighs, legs" : "");
    // Positive wording (personOnly says what to leave out of the sheet): her person from the references, the rest from the cover.
    const only = `From ${joinTags(rt)} she takes only her face, hair, skin and body; her outfit, setting and light come from ${pt}.`;
    head =
      slide.person === "full"
        ? paragraphs(
            sentences(refRoles({ roles: refs.roles, kinds }, rt), `${pt} is the cover photo from the same shoot: match its outfit, accessories, colour grade, light and camera look, but this is a different photo, with the new pose, camera angle and framing described below.`),
            block,
            sentences(
              "Her identity from the references is the highest priority: the same face and the same body at its real scale and proportions. The cover photo sets everything around her.",
              /tattoo/i.test(block) ? "Her tattoos show on her bare skin, exactly where her references place them." : "",
              `Her outfit and accessories come only from ${pt}.`,
              only,
            ),
          )
        : paragraphs(
            sentences(`${pt} is the source photo from the same shoot. The partly visible woman is the same woman as in ${R}: match her skin tone, marks, nails and body proportions, and her outfit and accessories from ${pt}.`),
            block,
            only,
          );
  } else if (withHer)
    head = `${pt} is the cover photo from the same shoot. She is the same woman as in ${pt}, with the same face, hair, skin and body, but this is a different photo, with the fresh pose, camera angle, framing and composition described below.`;
  else head = `${pt} is the source photo from the same shoot. Use it as the reference for the place, objects, colour grade, light and camera look. ${EMPTY_SCENE}`;
  const t2 = withHer ? t : t.replace(EMPTY_OPENER, "");
  // Every line the app adds is worded positively (owner: her sheets and the cover are already attached).
  const quality = withHer ? `${SLIDE_QUALITY} ${SLIDE_SKIN}` : SLIDE_QUALITY;
  return head + "\n\n" + t2 + " " + quality + " " + TEXT_KEEP + (withHer && !asksMakeup(t2) ? " " + makeupKeep(pt) : "");
}

/**
 * The changes one edit makes, for its finishing lines: the set's choices, plus a move to a new place when the writer
 * says this edit makes one (it does when the person's creative direction names a place, even with Scene off).
 */
export function editDims(dims: string[], changes: unknown): string[] {
  const c = typeof changes === "string" ? changes : "";
  return !dims.includes("scene") && /\b(scene|location|setting|place)\b/i.test(c) ? [...dims, "scene"] : dims;
}
