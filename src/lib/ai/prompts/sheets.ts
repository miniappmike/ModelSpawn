/** Reference sheet prompts. The face sheet is deliberately short and plain: a 2 by 3 grid, no accessories. */
import { fence } from "./rules";
import { CENTRE_PLACES, tattooPlaceLabel, type SheetTattoo } from "@/lib/sheet-options";

// The original, full wording: the sheet prompts were left out of the shortening (see ./rules-full.ts).
import { PROPORTIONS_RULE } from "./rules-full";
const SH_GLUTE_SIZE: Record<string, string> = {smaller:'noticeably smaller glutes than in the body photos',ssmaller:'slightly smaller glutes than in the body photos',slarger:'slightly fuller, larger glutes than in the body photos',larger:'noticeably fuller, larger glutes than in the body photos',xlarger:'much fuller, larger glutes than in the body photos',xxlarger:'extremely large, exaggerated glutes, far bigger than in the body photos, at full scale and never toned down'};
const SH_GLUTE_SHAPE: Record<string, string> = {round:'a round, full glute shape',heart:'a heart-shaped glute shape, fuller at the lower curve',lifted:'a lifted, toned, firm glute shape',athletic:'athletic, muscular glutes with visible muscle definition, like a regular gym-goer',soft:'a soft, natural glute shape with little muscle definition'};
const CUPS = ["A", "B", "C", "D", "DD", "E", "F", "G", "H", "I", "J"];

export interface SheetOptions {
  /** "covered" (also the old "default") and "bikini" are the two standard looks; "photo" and "custom" are the extras. */
  outfit?: "covered" | "bikini" | "default" | "photo" | "custom";
  outfitText?: string;
  gluteSize?: string;
  gluteShape?: string;
  cup?: string;
  /** Several body photos of different women, combined into one body (otherwise they are one body from several angles). */
  blend?: boolean;
  /** true: copy her tattoos into the sheet; false: clean skin; left out: no tattoo wording at all (older requests). */
  tattoos?: boolean;
  /** With tattoos on: tattoos her photos don't show, described by hand (a close-up photo of each one marked `photo`). */
  customTattoos?: SheetTattoo[];
}

const INK: Record<string, string> = { black: "black ink", grey: "black and grey shaded", color: "full colour" };

/**
 * The tattoos she added by hand, each placed by name (and drawn from its close-up photo when one came with it).
 * `firstPhoto` is the @image number of the first close-up photo: the photos follow her body photos, in list order.
 */
export function customTattooLine(list: SheetTattoo[] | undefined, firstPhoto: number): string {
  const items = (list ?? []).filter((t) => t.design.trim());
  if (!items.length) return "";
  let photo = firstPhoto;
  const each = items.map((t) => {
    const spot = tattooPlaceLabel(t.place).toLowerCase();
    const where = CENTRE_PLACES.includes(t.place) || !t.side || t.side === "middle" ? `on her ${spot}, centred` : `on her ${spot}, on the ${t.side} side of her body`;
    const look = [t.size, t.ink && INK[t.ink]].filter(Boolean).join(", ");
    const ref = t.photo ? `, its design copied exactly from @image${photo++}, the close-up photo of this tattoo` : "";
    return `${look ? `a ${look} ` : "a "}tattoo of ${fence(t.design.trim()).slice(0, 160)} ${where}${ref}`;
  });
  return `She also has these tattoos that her photos don't show; add each one exactly as described, on that spot, in every view where that spot is visible (a tattoo on her back shows only in the back and side views it faces): ${each.join("; ")}.`;
}

/**
 * The body sheet's tattoo sentence: keep every tattoo from her face and body references, or show none. `bodyTags` is
 * empty when the body photos are other women blended into one body (only their bodies are used, so not their tattoos).
 */
export function tattooSheetLine(tattoos: boolean | undefined, bodyTags: string): string {
  if (tattoos === undefined) return '';
  return tattoos
    ? `TATTOOS, copied exactly: she keeps every tattoo she has in @image1${bodyTags ? ` and in ${bodyTags}` : ''}, each with the same design, size, colour and placement, on the same spot in every view where that skin shows (a tattoo on her neck in @image1 stays on her neck in all four views, seen from the matching side). Where the outfit covers a tattoo it stays hidden, never printed on the fabric. Add no tattoos she does not have.`
    : 'Her skin has no tattoos in any view.';
}

/** Optional body fine-tuning, applied the same way in every view (artifact shTuneLine). */
export function tuneLine(o: SheetOptions): string {
  const parts: string[] = [];
  if (o.gluteSize && SH_GLUTE_SIZE[o.gluteSize]) parts.push(SH_GLUTE_SIZE[o.gluteSize]);
  if (o.gluteShape && SH_GLUTE_SHAPE[o.gluteShape]) parts.push(SH_GLUTE_SHAPE[o.gluteShape]);
  if (o.cup && CUPS.includes(o.cup)) parts.push(`a bust the full size of ${/^[AEFHI]/.test(o.cup) ? 'an' : 'a'} ${o.cup} cup, never reduced`);
  return parts.length ? `Body adjustments, applied the same way in every view: ${parts.join('; ')}. Everything else about her body (height, waist, hips, legs, arms, shoulders${o.blend ? ' and overall build) stays as in the composite body above' : ', overall build and skin) stays exactly as in the body photos'}.` : '';
}

/**
 * The face sheet (one face photo as @image1) and the four-view body turnaround (@image1 her face sheet or face photo,
 * @image2 to @image4 her body photos). `bodies` is how many body photos there are (true counts as 2, false as 1).
 */
export function sheetPrompts(hasSheet: boolean, bodies: boolean | number, o: SheetOptions = {}): { face: string; body: string } {
  const n = typeof bodies === 'number' ? Math.max(1, Math.min(3, Math.floor(bodies))) : bodies ? 2 : 1;
  const blend = n > 1 && !!o.blend;
  const COVERED = 'a plain white crop tube top and very short plain white shorts, both wrapped tightly and fitted close to her body, with bare feet';
  const BIKINI = 'a plain black bikini, a fitted triangle top and a matching bikini bottom, with bare feet';
  const outfit = o.outfit === 'photo' ? 'the exact outfit she wears in @image2' : o.outfit === 'custom' && o.outfitText?.trim() ? fence(o.outfitText.trim()) : o.outfit === 'bikini' ? BIKINI : COVERED;
  const tune = tuneLine(o);
  const tat = [tattooSheetLine(o.tattoos, blend ? '' : n === 3 ? '@image2, @image3 and @image4' : n === 2 ? '@image2 and @image3' : '@image2'), o.tattoos ? customTattooLine(o.customTattoos, n + 2) : ''].filter(Boolean).join(' ');
  const ident = (ref: string) => `Identity must be identical in every panel: the same face shape, eyes and eye colour, brows, nose, lips, jaw, skin tone, freckles, moles and marks as ${ref}, and the exact same hairstyle, hair colour, parting and length. She is an adult woman.`;
  const keep = tune ? 'Apart from the listed body adjustments, do not beautify, slim, shrink, age or change her.' : 'Do not beautify, slim, shrink, age or change her.';
  const look = 'Flat, even, diffused front studio lighting with soft fill and no dramatic shadows, neutral white balance so skin tone and hair colour read accurately, sharp focus on the face. Real, unretouched skin with fine visible pores and natural tonal variation. SKIN REALISM, always: render her as a real photographed person, never as a render, doll or illustration. If any input image looks waxy, airbrushed, plastic, over-smoothed, CGI, cartoon or anime, ignore that surface finish completely and keep only her identity, features and true skin tone. Her skin shows natural texture: visible pores on the nose, cheeks and forehead, fine peach fuzz, faint natural redness around the nose and cheeks, slight unevenness in tone, and a few tiny imperfections such as small blemishes, faint freckles or fine lines where they fit her. Natural skin with a little natural oil on the nose, no glossy, plastic, porcelain or blurred skin and no beauty filter. Hair has individual strands and a few flyaways. No earrings or necklaces. No text, labels, numbers, arrows, logos or watermarks anywhere.';
  const faceRef = hasSheet ? '@image1 (her face reference sheet)' : '@image1 (face reference)';
  const bodyRef = blend
    ? `${n === 3 ? '@image2, @image3 and @image4' : '@image2 and @image3'} (body references of ${n === 3 ? 'three' : 'two'} different women; only their bodies are used, never their faces, hair or skin)`
    : n === 3 ? '@image2, @image3 and @image4 (body references showing her from different angles, such as front, back and side)' : n === 2 ? '@image2 and @image3 (body references showing her from different angles, such as front and back or side)' : '@image2 (body reference)';
  return {
    face: 'Give me a no text, borderless face reference sheet of the woman in @image1 on a plain, clean white background, with no boxes, frames or borders around the portraits. One row she makes a straight, neutral face looking forward, then at 45 degrees, then in side profile. Next row she is smiling with realistic, non-perfect human teeth, forward, then at 45 degrees, then in side profile. She is bare shoulders and up, with her whole hair fully in frame and uncropped in every portrait, including the top of her head and the full length of her hair, and no accessories and no earrings.',
    body: `Create a clean character body reference sheet of the woman in ${faceRef}, with her body taken from ${bodyRef}. Four uncropped full-body views side by side in one row, separated by thin white vertical gutters, on one plain seamless mid-grey studio background, borderless with no boxes, frames or outlines, and nothing cut off at the edges. All four at exactly the same scale and standing on the same floor line, head to feet fully visible with a little space above and below: front view, three-quarter view turned to her left, left side profile, and back view. Pose in all four: standing straight and relaxed, arms slightly away from the body, feet hip-width apart, neutral friendly expression. Body adherence is strict: ${blend ? `her body is one composite of ${n === 3 ? 'all three' : 'both'} body references, blended into a single coherent body. Wherever they differ, take the more pronounced feature from whichever photo has it (the fuller bust, the smaller waist, the wider hips, the larger and rounder glutes, the thicker thighs, the more dramatic curves) instead of splitting the difference, so the result is never an average or more typical figure than the boldest photo. She is shown` : `match her exact body shape, build, shoulder width, bust, waist, hips, glutes, thighs, leg length, muscle tone, proportions and height ${n === 3 ? 'from all three body references' : n === 2 ? 'from both body references' : 'exactly as in @image2'}, shown`} in a neutral, non-sexual, fashion-catalogue way; neutral means the pose and framing only, never smaller or more modest proportions. ${PROPORTIONS_RULE}${tune ? ' ' + tune : ''} Outfit in all four views: ${outfit}.${tat ? ' ' + tat : ''} ${ident('@image1')} ${keep} ${look}`,
  };
}
