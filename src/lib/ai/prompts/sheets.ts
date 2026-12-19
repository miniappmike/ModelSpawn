/** Reference sheet prompts. The face sheet is deliberately short and plain: a 2 by 3 grid, no accessories. */
import { fence } from "./rules";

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
  /** False requests no tattoos. Otherwise the references speak for themselves. */
  tattoos?: boolean;
}

/** Optional body fine-tuning, applied the same way in every view (artifact shTuneLine). */
export function tuneLine(o: SheetOptions): string {
  const parts: string[] = [];
  if (o.gluteSize && SH_GLUTE_SIZE[o.gluteSize]) parts.push(SH_GLUTE_SIZE[o.gluteSize]);
  if (o.gluteShape && SH_GLUTE_SHAPE[o.gluteShape]) parts.push(SH_GLUTE_SHAPE[o.gluteShape]);
  if (o.cup && CUPS.includes(o.cup)) parts.push(`${/^[AEFHI]/.test(o.cup) ? 'an' : 'a'} ${o.cup} cup`);
  return parts.length ? `Body adjustments, applied the same way in every view: ${parts.join('; ')}.` : '';
}

/**
 * The face sheet (one face photo as @image1) and the four-view body turnaround (@image1 her face sheet or face photo,
 * @image2 to @image4 her body photos). `bodies` is how many body photos there are (true counts as 2, false as 1).
 */
export function sheetPrompts(_hasSheet: boolean, bodies: boolean | number, o: SheetOptions = {}): { face: string; body: string } {
  const n = typeof bodies === 'number' ? Math.max(1, Math.min(3, Math.floor(bodies))) : bodies ? 2 : 1;
  const blend = n > 1 && !!o.blend;
  const COVERED = 'a plain white crop tube top and very short plain white shorts, with bare feet';
  const BIKINI = 'a plain black bikini, a fitted triangle top and a matching bikini bottom, with bare feet';
  const outfit = o.outfit === 'photo' ? 'the exact outfit she wears in @image2' : o.outfit === 'custom' && o.outfitText?.trim() ? fence(o.outfitText.trim()) : o.outfit === 'bikini' ? BIKINI : COVERED;
  const tune = tuneLine(o);
  const bodyTags = ['@image2', '@image3', '@image4'].slice(0, n);
  const bodyRole = blend ? "Blend these bodies into one" : "This is the body";
  const note = fence(o.direction).trim();
  const direction = note ? `\nExtra direction for this sheet only (keep the required views, layout and identity): <<<${note}>>>` : "";
  return {
    face: 'Give me a no text, borderless face reference sheet of the woman in @image1 on a plain, clean white background, with no boxes, frames or borders around the portraits. One row she makes a straight, neutral face looking forward, then at 45 degrees, then in side profile. Next row she is smiling with realistic, non-perfect human teeth, forward, then at 45 degrees, then in side profile. She is bare shoulders and up, with her whole hair fully in frame and uncropped in every portrait, including the top of her head and the full length of her hair, and no accessories and no earrings.' + direction,
    body: [
      `This is the face @image1. ${bodyRole} ${bodyTags.join(" ")}.`,
      o.tattoos === false ? "No tattoos." : "",
      tune,
      "Create a body reference sheet. Four uncropped full-body views side by side in one row, separated by thin white vertical gutters, on one plain seamless mid-grey studio background, borderless with no boxes, frames or outlines, and nothing cut off at the edges. All four at exactly the same scale and standing on the same floor line, head to feet fully visible with a little space above and below: front view, three-quarter view turned to her left, left side profile, and back view. Pose in all four: standing straight and relaxed, arms slightly away from the body, feet hip-width apart, neutral friendly expression. No text, earrings or necklaces.",
      `Outfit in all four views: ${outfit}.`,
    ].filter(Boolean).join(" ") + direction,
  };
}
