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
  if (o.cup && CUPS.includes(o.cup)) parts.push(`a bust the full size of ${/^[AEFHI]/.test(o.cup) ? 'an' : 'a'} ${o.cup} cup, never reduced`);
  return parts.length ? `Body adjustments, applied the same way in every view: ${parts.join('; ')}. Everything else about her body (height, waist, hips, legs, arms, shoulders${o.blend ? ' and overall build) stays as in the composite body above' : ', overall build and skin) stays exactly as in the body photos'}.` : '';
}

/**
 * The face sheet (one face photo as @image1) and the four-view body turnaround (@image1 her face sheet or face photo,
 * @image2 to @image4 her body photos). `bodies` is how many body photos there are (true counts as 2, false as 1).
 */
export function sheetPrompts(_hasSheet: boolean, bodies: boolean | number, o: SheetOptions = {}): { face: string; body: string } {
  const n = typeof bodies === 'number' ? Math.max(1, Math.min(3, Math.floor(bodies))) : bodies ? 2 : 1;
  const blend = n > 1 && !!o.blend;
  const COVERED = 'a plain white crop tube top and very short plain white shorts, both wrapped tightly and fitted close to her body, with bare feet';
  const BIKINI = 'a plain black bikini, a fitted triangle top and a matching bikini bottom, with bare feet';
  const outfit = o.outfit === 'photo' ? 'the exact outfit she wears in @image2' : o.outfit === 'custom' && o.outfitText?.trim() ? fence(o.outfitText.trim()) : o.outfit === 'bikini' ? BIKINI : COVERED;
  const tune = tuneLine(o);
  const bodyTags = ['@image2', '@image3', '@image4'].slice(0, n);
  const bodyRole = blend ? "Blend these bodies into one" : "This is the body";
  const note = fence(o.direction).trim();
  const direction = note ? `\nExtra direction: <<<${note}>>>` : "";
  return {
    face: "This is the face @image1. Make a borderless face reference sheet on white, without text or accessories. Show front, 45 degrees and profile in each row, neutral on top and smiling below. Frame from the shoulders up with all hair visible." + direction,
    body: [
      `This is the face @image1. ${bodyRole} ${bodyTags.join(" ")}.`,
      o.tattoos === false ? "No tattoos." : "",
      tune,
      "Four uncropped full-body views in one row on grey, standing relaxed at the same scale, front, left three-quarter, left profile and back. No text, borders, earrings or necklaces.",
      `Outfit in all four views: ${outfit}.`,
    ].filter(Boolean).join(" ") + direction,
  };
}
