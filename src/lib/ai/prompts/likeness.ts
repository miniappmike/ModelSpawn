/**
 * The likeness system from the artifact (A10, A17, A18, A19), word for word: the full report, the quick score that runs
 * on generated images, the likeness fix (repaint the person) and the face fix (repaint only the face).
 */
import { FIX_TEXT_MAX } from "@/lib/inject-meta";
import { asksMakeup, PROPORTIONS_WORDS, fence, joinTags } from "./rules";
import { cutAt, identityBlock, paragraphs, personOnly, priority, realKeep, refRoles, sentences, tattooLine } from "./lean";
import { pickAnchors, type Anchors, type ModelFamily } from "./identity";

/**
 * Makeup is a styling choice, like the outfit, so the checkers judge the features under it. Not in the artifact: added
 * because lipstick and eyeshadow were being scored as lip and eye drift, and "fixed" back to a bare face.
 */
export const MAKEUP_SCORE_RULE =
  "MAKEUP IS NOT IDENTITY: she may wear makeup on purpose, so ignore it like the outfit. Judge the features underneath: eye shape and iris colour, lip shape and fullness, brow shape, face shape and skin undertone. Never mark a trait down for lipstick or lip colour, eyeshadow, eyeliner, lashes, brow tint, blush, bronzer, contour, highlighter, foundation or powder, and never write a fix about makeup or lip colour. Freckles or marks covered by foundation count as hidden, not missing.";

/**
 * Fine details can't be judged on a small or distant face. Not in the artifact: added because iris colour was being
 * marked down in full-body shots where the eyes are a few pixels across.
 */
export const DISTANCE_SCORE_RULE =
  "SMALL OR DISTANT FACES: when the face in the generated image is small (a full-body or wide shot), soft, in shadow or low-resolution, fine details cannot be judged. Then do not score or mention iris colour, freckles, small moles, fine skin texture or small face piercings; score eyes on shape and spacing only, and the face on its overall shape and proportions, and give the benefit of the doubt. Only mark a fine detail down when it is clearly visible and clearly different, and never write a fix about a detail you could not see clearly.";

/** A fix that is really about makeup (lip colour, eyeshadow...), which the prompts tell the checker not to write. */
const makeupFix = (f: string) => asksMakeup(f) || /\blip(s)?\b[^;,.]*\b(colou?r|pink|red|nude|burgundy|berry|plum|dark|glossy|matte)\b|\b(pink|red|nude|burgundy|berry|plum|natural)\b[^;,.]*\blips?\b/i.test(f);

/** A suggested fix about clothing: a likeness fix never changes the outfit, so these are dropped. */
const clothingFix = (f: string) =>
  /\b(outfit|cloth(es|ing)|garment|wearing|dress|skirt|shorts|jeans|trousers|pants|leggings|top|shirt|t-shirt|tee|blouse|sweater|jumper|hoodie|jacket|coat|bra|bikini|lingerie|underwear|panties|thong|briefs|bodysuit|sleeve|hem|neckline|shoes?|boots?|sneakers|trainers|heels|socks)\b/i.test(f);

/** Worn items (not the person's body): never a likeness difference, so never a fix. */
/** A piercing is a body mark, not an accessory, even when it is a ring or a stud ("small silver nose ring"). */
const piercingFix = (f: string) => /\bpierc(ed|ing|ings)\b|\b(nose|nostril|septum|lip|labret|navel|belly|eyebrow|brow|tongue|nipple|cheek)\s+(rings?|studs?|hoops?|bars?|barbells?)\b/i.test(f);

const accessoryFix = (f: string) =>
  !piercingFix(f) &&
  /\b(accessor(y|ies)|cuffs?|bracelets?|wristbands?|chokers?|collars?|necklaces?|chains?|pendants?|earrings?|rings?|watch(es)?|jewel(l)?ery|belts?|gloves?|hats?|caps?|beanies?|scarf|scarves|headbands?|hair\s?(clips?|ties?|bands?|pins?|bows?)|ribbons?|sunglasses|glasses|spiked|studded|harness|garter)\b/i.test(f);

const ACCESSORY_RULE =
  "Compare only the person's own visible physical features. Never score, mention or list anything she wears or carries: no accessories, jewellery, cuffs, bracelets, chokers, belts, hats, glasses, hair accessories or clothing, whether or not the reference shows them.";

// ---------- A10: full report ----------

/** The measured scores the full report must agree with (the one scoring pass, shared with the quick badge). */
function anchorBlock(a?: QuickLikeness): string {
  if (!a || a.score == null) return "";
  const t = (n: number | null) => (n == null ? "not visible" : `${Math.round(n * 10) / 10}/10`);
  return `\nMEASURED SCORES (already decided by the main scoring pass; do not re-score or contradict them): match ${a.score}/100; face ${t(a.sc.face)}, hair ${t(a.sc.hair)}, skin ${t(a.sc.skin)}, body ${t(a.sc.body)}${a.hidden.length ? `; not scored (hidden): ${a.hidden.join(", ")}` : ""}. Set "overall" to ${a.score}. Give each trait a score in line with these (face traits near the face score, hair traits near the hair score, build and body proportions near the body score). Your job here is to explain: what the reference shows, what the generated image shows, the fix, the edit prompt and the revised prompt.\n`;
}

export function likenessReportPrompt(o: { profile: string; refCount: number; isSheet: boolean; used: string; anchor?: QuickLikeness }): string {
  const { refCount, used } = o;
  return `You are a strict likeness checker for an AI character workflow. The first ${refCount} attached image${refCount > 1 ? "s are" : " is"} the REFERENCE for the character${o.isSheet ? " (a character reference sheet)" : ""}. The LAST attached image is a newly GENERATED image that is meant to show the same character.

CHARACTER PROFILE (ground truth):
${o.profile}

Compare the face and identity of the person in the generated image with the reference. Ignore differences in pose, outfit, setting, lighting, camera and expression unless they hide a trait. Do not name or identify anyone.${anchorBlock(o.anchor)}
${MAKEUP_SCORE_RULE}
${DISTANCE_SCORE_RULE}

Score each of these traits from 0 to 10, where 10 means indistinguishable from the reference, and skip any trait that cannot be seen in the generated image: Face shape, Eyes (colour and shape), Brows, Nose, Lips, Jaw and cheekbones, Skin tone, Freckles moles and marks, Hair colour, Hair texture length and hairline, Build, Body proportions (shoulders, bust, waist, hips, glutes, legs). ${ACCESSORY_RULE}
Give an overall likeness score from 0 to 100 for whether a viewer would see the same person, weighting eyes, nose, face shape and marks most, and body proportions heavily whenever the body is visible. Be honest; do not inflate.
For every trait under 9, write "fix": a short, concrete, positive phrase that describes the reference version of that trait (for example "deep hazel almond-shaped eyes with a slight upturn at the outer corners").
Write "edit_prompt": 2 to 4 sentences for an image-editing model that has the generated image and the reference sheet loaded: keep the pose, outfit, setting, light, framing and expression exactly, and change only the drifted face and hair traits to match the reference, naming each fix.
${
  used
    ? `The user made the image with this prompt:
<<<${fence(used.slice(0, 6000))}>>>
Write "revised_prompt": the same prompt with everything else kept, but with the identity strengthened. Put the corrected traits as clear anchors near the start, repeat the three most drifted traits briefly near the end, and remove any wording that may have caused the drift. Keep its style and length.`
    : 'Set "revised_prompt" to an empty string.'
}
Use plain, concrete wording for body shape, at the true scale of her figure, and always describe the character as an adult. ${PROPORTIONS_WORDS} A figure that came out smaller or more average than the reference is a difference to list.

Reply with only a JSON object:
{"overall": number, "verdict": "one sentence", "traits": [{"trait": "Eyes", "score": number, "reference": "short description", "generated": "short description", "fix": "phrase or empty"}], "edit_prompt": "...", "revised_prompt": "..."}`;
}

/**
 * A report trait's fix as an instruction for the likeness fix: the fixes are descriptions of her ("slim athletic build
 * with a petite-to-average frame"), which an edit model reads as a caption and changes little. "Change her build from
 * extremely curvy ... to slim athletic build ..." says what to change, and from what.
 */
export function fixInstruction(name: string, fix: string, now?: string): string {
  const what = name.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase();
  const low = (t: string) => {
    const x = t.trim().replace(/[.;]+$/, "");
    return x.charAt(0).toLowerCase() + x.slice(1);
  };
  const to = low(fix);
  if (!what) return to;
  // What the image shows now, so the change is relative ("from extremely curvy ... to slim athletic ..."): that is what
  // made an edit model actually reshape her body.
  const from = now?.trim() ? low(now).slice(0, 160) : "";
  // Capped to what a fix request accepts, so a long report line never fails the fix with "Too big".
  return cutAt(from ? `Change her ${what} from ${from} to ${to}` : `Change her ${what} to ${to}`, FIX_TEXT_MAX);
}

export interface LikenessReport {
  overall: number;
  verdict: string;
  traits: { name: string; score: number; reference: string; generated: string; fix: string }[];
  editPrompt: string;
  revisedPrompt: string;
}

const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.trim().slice(0, n) : typeof v === "number" ? String(v) : "");
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(Math.round(n), lo), hi);

export function parseLikenessReport(raw: unknown): LikenessReport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The model returned a report in an unexpected format. Try again.");
  const r = raw as Record<string, unknown>;
  const overall = Number(r.overall);
  if (!Number.isFinite(overall)) throw new Error("The model returned a report without a score. Try again.");
  const traits = (Array.isArray(r.traits) ? r.traits : [])
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .map((t) => ({ name: str(t.trait ?? t.name, 60), score: Number(t.score), reference: str(t.reference, 300), generated: str(t.generated, 300), fix: str(t.fix, 200) }))
    .filter((t) => t.name && Number.isFinite(t.score) && !accessoryFix(t.name))
    .map((t) => ({ ...t, score: clamp(t.score, 0, 10), fix: makeupFix(t.fix) || accessoryFix(t.fix) ? "" : t.fix }))
    .slice(0, 16);
  return { overall: clamp(overall, 0, 100), verdict: str(r.verdict, 400), traits, editPrompt: str(r.edit_prompt, 3000), revisedPrompt: str(r.revised_prompt, 12000) };
}

/** Plain text of a report, for the History list. */
export function likenessReportText(r: LikenessReport): string {
  const fixes = r.traits.filter((t) => t.fix);
  return [
    `Overall: ${r.overall}/100`,
    r.verdict,
    fixes.length ? `Fixes:\n${fixes.map((t) => `- ${t.name}: ${t.fix}`).join("\n")}` : "",
    r.editPrompt ? `Edit prompt:\n${r.editPrompt}` : "",
    r.revisedPrompt ? `Revised prompt:\n${r.revisedPrompt}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------- A17: quick score ----------

export function quickLikenessPrompt(roles: string[], cmp: boolean): string {
  const n = roles.length;
  return `The first ${n} attached image${n > 1 ? "s show" : " shows"} one adult woman, the identity reference: ${roles.map((role, i) => `image ${i + 1} is ${role}`).join("; ")}. ${cmp ? "The SECOND-TO-LAST image is the ORIGINAL photo before a likeness fix. " : ""}The LAST image is a newly generated photo that should show the same woman${cmp ? " (the fixed version of the original)" : ""}. Compare identity only. Ignore pose, outfit, setting, light, camera and expression. Do not name or identify anyone. ${MAKEUP_SCORE_RULE} ${ACCESSORY_RULE}
${DISTANCE_SCORE_RULE}
First list the concrete differences you can see between the reference and the generated woman (face shape, eyes, nose, mouth, hair colour, hair cut and length, skin tone and freckles, tattoos and piercings, and the body shape and proportions that are visible: shoulders, bust, waist, hips, glutes, thighs). Then score each trait on its own from 0 to 10 with this scale: 10 indistinguishable, 8 clearly the same person with small differences, 6 the same type but noticeably different, 4 or less a different person. Use the full scale and score each trait independently; do not give the same number to everything.
ONLY SCORE WHAT YOU CAN SEE in the generated image. If a trait is mostly hidden (for example the face or eyes behind a phone, hands, hair or sunglasses, a back view, hips and glutes hidden by a seated pose, a table or loose clothing, legs out of frame), set it to null instead of guessing or marking it down. If a trait is only partly visible, score just the visible part and do not penalise what is hidden. Never lower a score because something cannot be seen. ${DISTANCE_SCORE_RULE}
${cmp ? `Score the LAST image. Then compare it directly with the ORIGINAL against the reference and set "verdict" to "better" if the fixed image is clearly closer to the reference woman, "worse" if the original was clearly closer, or "same" if the difference is small, with "verdict_reason" as one short sentence naming what changed. Also score the ORIGINAL on the same traits in "original", using the same scale and the same rules, so the two can be compared number for number.\n` : ""}Reply with only JSON: {${cmp ? '"verdict": "better", "verdict_reason": "...", ' : ""}"differences": ["..."], "face_shape": 0 or null, "eyes": 0 or null, "nose_mouth": 0 or null, "hair_colour": 0 or null, "hair_cut": 0 or null, "skin": 0 or null, "upper_body": 0 or null (shoulders, bust, arms), "lower_body": 0 or null (waist, hips, glutes, thighs, legs), "hidden": ["short names of the traits you set to null"], "outfit": "one short line listing every garment, shoe and accessory the woman wears in the LAST image, with type, colour, fabric and fit, e.g. black fitted long-sleeve top, grey tie-dye bike shorts, thin silver necklace", "fixes": ["one short concrete phrase per drifted trait that describes the REFERENCE version, for example deep burgundy wine-red hair rather than bright red, wide curvy hips and full rounded glutes with a narrow waist, or no navel piercing"]${cmp ? ', "original": {"face_shape": 0 or null, "eyes": 0 or null, "nose_mouth": 0 or null, "hair_colour": 0 or null, "hair_cut": 0 or null, "skin": 0 or null, "upper_body": 0 or null, "lower_body": 0 or null}' : ""}}`;
}

export interface QuickScores {
  face: number | null;
  hair: number | null;
  skin: number | null;
  upper: number | null;
  lower: number | null;
  body: number | null;
}

export interface QuickLikeness {
  /** 0-100, or null when nothing could be scored. */
  score: number | null;
  sc: QuickScores;
  fixes: string[];
  diffs: string[];
  hidden: string[];
  verdict: "better" | "same" | "worse" | null;
  why: string;
  /** What she wears in the checked image, so a fix can keep it. */
  outfit: string;
  /** The original's match score (0-100) from the same check, when a fix was compared. */
  originalScore: number | null;
}

/** How many points the fix must gain or lose against the original to count as closer or further. */
export const VERDICT_MARGIN = 3;

const WEIGHTS = { face: 0.45, hair: 0.2, skin: 0.1, upper: 0.1, lower: 0.15 } as const;

/** Artifact quickLike scoring: face .45, hair .20, skin .10, upper body .10, lower body .15, over what was visible. */
function scoreTraits(o: Record<string, unknown>): { score: number | null; sc: QuickScores } {
  const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.min(10, Number(v))));
  const avg = (a: (number | null)[]) => {
    const x = a.filter((v): v is number => v != null);
    return x.length ? x.reduce((p, q) => p + q, 0) / x.length : null;
  };
  const sc: QuickScores = {
    face: avg([num(o.face_shape), num(o.eyes), num(o.nose_mouth)]),
    hair: avg([num(o.hair_colour), num(o.hair_cut)]),
    skin: num(o.skin),
    upper: num(o.upper_body),
    lower: num(o.lower_body),
    body: null,
  };
  sc.body = avg([sc.upper, sc.lower]);
  let tot = 0;
  let wt = 0;
  for (const k of Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]) {
    const v = sc[k];
    if (v != null) {
      tot += v * WEIGHTS[k];
      wt += WEIGHTS[k];
    }
  }
  return { score: wt ? Math.round((tot / wt) * 10) : null, sc };
}

/**
 * The verdict is decided by the two scores, never by the model's own opinion: a fix that scores higher can't be
 * labelled "further from her". The model's verdict is only a fallback when one of the two couldn't be scored.
 */
export function verdictFor(fix: number | null, original: number | null): QuickLikeness["verdict"] {
  if (fix == null || original == null) return null;
  const d = fix - original;
  return d >= VERDICT_MARGIN ? "better" : d <= -VERDICT_MARGIN ? "worse" : "same";
}

export function parseQuickLikeness(r: unknown, cmp: boolean): QuickLikeness {
  const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
  const { score, sc } = scoreTraits(o);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const fixes = strings(o.fixes).filter((x) => x.trim() && !makeupFix(x) && !clothingFix(x) && !accessoryFix(x)).map((x) => x.trim().slice(0, 160)).slice(0, 6);
  const diffs = strings(o.differences).map((x) => x.slice(0, 160)).slice(0, 8);
  const hidden = strings(o.hidden).filter((x) => x.trim()).map((x) => x.trim().replace(/_/g, " ").slice(0, 30)).slice(0, 6);
  const said = cmp && (["better", "same", "worse"] as const).includes(o.verdict as never) ? (o.verdict as "better" | "same" | "worse") : null;
  const originalScore = cmp && o.original && typeof o.original === "object" ? scoreTraits(o.original as Record<string, unknown>).score : null;
  const byScores = cmp ? verdictFor(score, originalScore) : null;
  const verdict = cmp ? byScores ?? said : null;
  // The model's reason is only shown when it agrees with the verdict that is shown.
  const why = verdict && (!said || said === verdict) && typeof o.verdict_reason === "string" ? o.verdict_reason.slice(0, 200) : "";
  const outfit = typeof o.outfit === "string" ? o.outfit.replace(/\s+/g, " ").trim().slice(0, 300) : "";
  return { score, sc, fixes, diffs, hidden, verdict, why, originalScore, outfit };
}

// ---------- A18: likeness fix ----------

/** References for a fix, in @image2... order: roles, kinds (pack crops only) and the pack's anchors. */
export interface FixRefs {
  roles: string[];
  kinds: string[];
  anchors: Anchors | null;
  usePack: boolean;
}

const bodyRefTags = (kinds: string[], tags: string[]) => joinTags(kinds.map((k, i) => (k === "body" || k === "side" ? tags[i] : null)).filter((x): x is string => !!x));

/** A likeness fix corrects who she is, never what she wears. */
export const OUTFIT_LOCK =
  "OUTFIT LOCK: every garment, shoe and accessory in @image1 stays exactly as it is, with the same type, length, coverage, colour and fabric; nothing is shortened, removed, swapped or made more revealing.";

/**
 * The sheets show her in a plain white tube top and shorts (or a black bikini). That clothing was leaking into fixed
 * photos even when the pack had no outfit note, so it is always named, whatever the pack says.
 */
export const SHEET_CLOTHES_RULE =
  "The references show her in plain white or black sheet clothing (a tube top, shorts or a bikini) only so her shape is visible: never put any of it on her; the new body only fills the clothes in @image1.";

/** Repaints the person in @image1 from her references. */
export function likenessFixPrompt(R: FixRefs, fixes: string[], frame: string | undefined, _family: ModelFamily, outfit?: string): string {
  const tags = R.roles.map((_, i) => "@image" + (i + 2));
  const block = identityBlock(R.usePack ? R.anchors : null, frame);
  const sheetOutfit = R.usePack ? R.anchors?.sheetOutfit : "";
  const who = (fixes ?? []).filter((f) => !clothingFix(f) && !accessoryFix(f));
  const keep = (outfit ?? "").replace(/\s+/g, " ").trim().replace(/\.$/, "").slice(0, 300);
  return paragraphs(
    sentences(
      "@image1 is the PHOTO TO EDIT: its pose, expression, outfit, props, background, light and framing stay exactly as they are.",
      refRoles(R, tags),
      `${tags.length > 1 ? "These are REFERENCE PHOTOS of the same woman" : "This is a REFERENCE PHOTO of her"}, used only for who she is.`,
    ),
    block,
    sentences(
      `Rebuild only who she is: the woman in @image1 becomes the woman from ${joinTags(tags)}, with her facial structure, hair, skin tone and body proportions, not those of the woman currently in @image1.`,
      who.length > 0 && `Fix in particular: ${who.join("; ")}.`,
      priority("the photo"),
      tattooLine(R.usePack ? R.anchors : null),
    ),
    sentences(keep && `OUTFIT TO KEEP, exactly as @image1 shows it: ${keep}.`, OUTFIT_LOCK, SHEET_CLOTHES_RULE, personOnly(tags, true, sheetOutfit || ""), "Keep the makeup from @image1 and add no tattoos or piercings she lacks."),
    realKeep("@image1"),
  );
}

// ---------- A19: face fix ----------

export function faceFixPrompt(R: { roles: string[]; anchors: Anchors | null }, o: { hair?: boolean; note?: string } = {}): string {
  const tags = R.roles.map((_, i) => "@image" + (i + 2));
  const ref = joinTags(tags);
  const roles = tags.map((t, i) => `${t} is ${R.roles[i]}`).join(", ");
  const block = identityBlock(R.anchors, o.hair ? "face, hair" : "face").replace(/ Hair: [^.]*\./, (m) => (o.hair ? m : ""));
  const hairLine = o.hair
    ? "Also match her hair colour and hairline, but keep the hairstyle, length, parting and how the hair falls exactly as in @image1."
    : "Keep the hair exactly as in @image1: the same style, colour, length and parting.";
  return paragraphs(
    sentences(
      `FACE-ONLY EDIT of @image1. ${roles}${tags.length > 1 ? "; they all show the same woman" : ""}.`,
      `Replace only the face of the woman in @image1 with her face from ${ref}, so she is unmistakably the reference woman: the same face shape and bone structure, eyes and eye colour, brows, nose, lips, facial skin tone and face marks.`,
    ),
    block,
    sentences(
      hairLine,
      "Keep the head position, gaze and expression from @image1, and match its light, colour, sharpness and grain on the new face, blended into the neck and hairline with no visible edge. If part of her face is hidden in @image1, change only what is visible.",
    ),
    sentences(
      `Change nothing else: her body, outfit, hands, pose, props, background and framing stay exactly as in @image1. Take only her face from ${ref}, never ${tags.length > 1 ? "their" : "its"} grid, background, hairstyle or clothing.`,
      `Keep the makeup from @image1, rebuilt on her features${o.note && asksMakeup(o.note) ? ", except as the note below asks" : ""}, and add no tattoos or piercings she lacks.`,
      "Realistic facial skin texture with pores and small imperfections; no smoothing, glossy, waxy or CGI look.",
      o.note && `Note: ${fence(o.note).slice(0, 160)}`,
    ),
  );
}
