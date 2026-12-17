/** Reference sheet prompts. The face sheet is deliberately short and plain: a 2 by 3 grid, no accessories. */
import { fence } from "./rules";

/**
 * The body sheet's own proportions rule. Said only in positive words: no "average" or "normalise" (owner's call,
 * Dec 17: naming what to avoid can pull the model toward it).
 */
export const SHEET_PROPORTIONS_RULE =
  'EXAGGERATED PROPORTIONS STAY: an extreme or exaggerated figure in the body photos (for example a very large bust, a very small waist, very wide hips, very large glutes or very thick thighs) is reproduced at the same scale and ratios, exactly as large and as curvy as in the photos.';
const SH_GLUTE_SIZE: Record<string, string> = {smaller:'noticeably smaller glutes than in the body photos',ssmaller:'slightly smaller glutes than in the body photos',slarger:'slightly fuller, larger glutes than in the body photos',larger:'noticeably fuller, larger glutes than in the body photos',xlarger:'much fuller, larger glutes than in the body photos',xxlarger:'extremely large, exaggerated glutes, far bigger than in the body photos, at full scale and never toned down'};
const SH_GLUTE_SHAPE: Record<string, string> = {round:'a round, full glute shape',heart:'a heart-shaped glute shape, fuller at the lower curve',lifted:'a lifted, toned, firm glute shape',athletic:'athletic, muscular glutes with visible muscle definition, like a regular gym-goer',soft:'a soft, natural glute shape with little muscle definition'};
const CUPS = ["A", "B", "C", "D", "DD", "E", "F", "G", "H", "I", "J"];

export interface SheetOptions {
  direction?: string;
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
  /** Set on the server only: tags of the images a quick vision look found tattoos in (used when `tattoos` is false). */
  inked?: string[];
}

/**
 * The body sheet's tattoo sentence (owner's rule: the word "tattoo" only goes in when it has to).
 * - "Keep her tattoos" ticked: copy every tattoo from her face and body references. `bodyTags` is empty when the body
 *   photos are other women blended into one body (only their bodies are used, so not their tattoos).
 * - Unticked: nothing at all, unless a quick look found tattoos in some of the images (`inked`, their tags); then one
 *   line says the ink in those images isn't hers.
 */
export function tattooSheetLine(tattoos: boolean | undefined, bodyTags: string, inked: string[] = []): string {
  if (tattoos === undefined) return '';
  if (!tattoos) return inked.length ? `The tattoos visible in ${listTags(inked)} are not part of her: in all four views that skin is clean and bare.` : '';
  return `TATTOOS, copied exactly: she keeps every tattoo she has in @image1${bodyTags ? ` and in ${bodyTags}` : ''}, each with the same design, size, colour and placement, on the same spot in every view where that skin shows (a tattoo on her neck in @image1 stays on her neck in all four views, seen from the matching side). Where the outfit covers a tattoo it stays hidden, never printed on the fabric. Add no tattoos she does not have.`;
}

/** "@image2", "@image2 and @image3", "@image2, @image3 and @image4". */
export function listTags(tags: string[]): string {
  return tags.length < 2 ? (tags[0] ?? '') : `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}`;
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
  const bodyTags = ['@image2', '@image3', '@image4'].slice(0, n);
  const bodyList = listTags(bodyTags);
  const tat = tattooSheetLine(o.tattoos, blend ? '' : bodyList, o.inked);
  const ident = (ref: string) => `Identity must be identical in every panel: the same face shape, eyes and eye colour, brows, nose, lips, jaw, skin tone, freckles, moles and marks as ${ref}, and the exact same hairstyle, hair colour, parting and length. She is an adult woman.`;
  const keep = tune ? 'Apart from the listed body adjustments, do not beautify, slim, shrink, age or change her.' : 'Do not beautify, slim, shrink, age or change her.';
  const look = 'Flat, even, diffused front studio lighting with soft fill, neutral white balance so skin tone and hair colour read accurately, sharp focus on the face. She is a real photographed person, never a render, doll or illustration: real, unretouched skin with visible pores, fine peach fuzz and slight natural unevenness in tone, with no glossy, plastic or airbrushed finish and no beauty filter. If an input image looks waxy, airbrushed, CGI or cartoon, keep only her identity and true skin tone from it, never that finish. Hair has individual strands and a few flyaways. No earrings or necklaces. No text, labels, numbers, arrows, logos or watermarks anywhere.';
  // Every image gets its job first, by its tag, so the face and the body each come from one place.
  const faceRole = `@image1 is her ${hasSheet ? 'face reference sheet' : 'face photo'}: use it only for her face, hair, skin tone and identity.`;
  const bodyRole = blend
    ? `${bodyList} show the bodies of ${n === 3 ? 'three' : 'two'} different women: use them only for body shape and proportions, never for their faces, hair, makeup or skin tone.`
    : `${bodyList} ${n > 1 ? 'are her body' : 'is her body'}: use ${n > 1 ? 'them' : 'it'} only for her body shape and proportions, never for the face, hair, makeup or skin tone.`;
  const parts = 'shoulder width, bust size and shape, waist, hips, glutes, thighs, leg length, muscle tone and height';
  const body = blend
    ? `BODY, one composite of ${bodyList}, blended into a single coherent body: take each feature from the photo where it is most pronounced (the fullest bust, the smallest waist, the widest hips, the largest and roundest glutes, the thickest thighs, the most dramatic curves), at its full size, so she matches the boldest photo in every feature.`
    : n > 1
      ? `BODY, copied exactly from ${bodyList}, which show the same body from different angles: the same ${parts} as in those photos. Build each view from the photo that shows that side of her (her front from the photo showing her front, her back from the photo showing her back). Where the photos differ, use the fuller, more pronounced shape at its full size.`
      : `BODY, copied exactly from @image2: the same ${parts} as in @image2, at full size.`;
  const note = fence(o.direction).trim();
  const direction = note ? `\nExtra direction for this sheet only (keep the required views, layout and identity): <<<${note}>>>` : "";
  return {
    face: 'Give me a no text, borderless face reference sheet of the woman in @image1 on a plain, clean white background, with no boxes, frames or borders around the portraits. One row she makes a straight, neutral face looking forward, then at 45 degrees, then in side profile. Next row she is smiling with realistic, non-perfect human teeth, forward, then at 45 degrees, then in side profile. She is bare shoulders and up, with her whole hair fully in frame and uncropped in every portrait, including the top of her head and the full length of her hair, and no accessories and no earrings.' + direction,
    body: `${faceRole} ${bodyRole} Create a clean character body reference sheet of this woman, with her face from @image1 and her body from ${bodyList}. ${body} ${SHEET_PROPORTIONS_RULE}${tune ? ' ' + tune : ''} Four uncropped full-body views side by side in one row, separated by thin white vertical gutters, on one plain seamless mid-grey studio background, borderless with no boxes, frames or outlines, and nothing cut off at the edges. All four at exactly the same scale and standing on the same floor line, head to feet fully visible with a little space above and below: front view, three-quarter view turned to her left, left side profile, and back view. Pose in all four: standing straight and relaxed, arms slightly away from the body, feet hip-width apart, neutral friendly expression, shown in a neutral, non-sexual, fashion-catalogue way; neutral means the pose and framing only, and her proportions stay at full size. Outfit in all four views: ${outfit}.${tat ? ' ' + tat : ''} ${ident('@image1')} ${keep} ${look}${direction}`,
  };
}
