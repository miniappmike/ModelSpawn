/** Reference sheet prompts. The face sheet is deliberately short and plain: a 2 by 3 grid, no accessories. */
import { tuneSentences, type BodyTune } from "@/lib/body-tune";
import { bodyReadSentence, type BodyRead } from "./body-read";
import { fence } from "./rules";

export interface SheetOptions {
  direction?: string;
  /** Several body photos of different women, combined into one body (otherwise they are one body from several angles). */
  blend?: boolean;
  /** False asks for plain skin, without the word "tattoo" (owner's rule: naming tattoos adds some). Otherwise the references speak for themselves. */
  tattoos?: boolean;
  /** Optional fine-tuning from the sliders; only what was moved is set. */
  tune?: BodyTune;
  /** Her build read from the body photos. Set on the server only (src/lib/body-read.ts); missing = the size line alone. */
  read?: BodyRead | null;
}

/**
 * The face sheet (one face photo as @image1) and the four-view body turnaround (@image1 her face sheet or face photo,
 * @image2 to @image4 her body photos). `bodies` is how many body photos there are (true counts as 2, false as 1).
 */
export function sheetPrompts(_hasSheet: boolean, bodies: boolean | number, o: SheetOptions = {}): { face: string; body: string } {
  const n = typeof bodies === 'number' ? Math.max(1, Math.min(3, Math.floor(bodies))) : bodies ? 2 : 1;
  const blend = n > 1 && !!o.blend;
  // A microbikini so the fabric doesn't flatten her bust (owner, Jan 1). No fit or size words (fitted, tight, hip-width) in the bikini or pose: they can pull her body smaller than the body photos.
  const BIKINI = 'a plain black microbikini with thin string ties, and bare feet';
  const bodyTags = ['@image2', '@image3', '@image4'].slice(0, n);
  const bodyRole = blend ? "Blend these bodies into one" : "This is the body";
  // Said right after the images' roles, as a fact (owner, Jan 1: her bust and hips came out a little smaller). "Same" so a
  // slim body isn't enlarged. Her abs are named because they came out flat on a real sheet (owner, Jan 2). A part moved on a fine-tune slider leaves this line, so the two never disagree.
  const tags = bodyTags.join(" ");
  const tune = o.tune ?? {};
  const parts = [!tune.bust && "bust", !blend && !tune.waist && "waist", "hips", !tune.butt && "glutes", "thighs"].filter(Boolean) as string[];
  const list = `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  const size = [
    `In every view her ${list} are ${blend ? "as full and as wide as the fullest of" : "the same size, fullness and width as in"} ${tags}${blend ? "" : ", with the same ab definition and muscle tone"}.`,
    o.read ? bodyReadSentence(o.read, tune, tags, blend) : null,
    ...tuneSentences(tune, tags),
  ].filter(Boolean).join(" ");
  const note = fence(o.direction).trim();
  const direction = note ? `\nExtra direction for this sheet only (keep the required views, layout and identity): <<<${note}>>>` : "";
  return {
    face: 'Give me a no text, borderless face reference sheet of the woman in @image1 on a plain, clean white background, with no boxes, frames or borders around the portraits. One row she makes a straight, neutral face looking forward, then at 45 degrees, then in side profile. Next row she is smiling with realistic, non-perfect human teeth, forward, then at 45 degrees, then in side profile. She is bare shoulders and up, with her whole hair fully in frame and uncropped in every portrait, including the top of her head and the full length of her hair, and no accessories and no earrings.' + direction,
    body: [
      `This is the face @image1. ${bodyRole} ${bodyTags.join(" ")}.`,
      size,
      o.tattoos === false ? "Her skin is plain and natural in every view." : "",
      "Create a body reference sheet. Four uncropped full-body views side by side in one row, all the same width, separated by thin white vertical gutters, on one plain seamless mid-grey studio background, borderless with no boxes, frames or outlines, and nothing cut off at the edges. All four at exactly the same scale and standing on the same floor line, head to feet fully visible with a little space above and below: front view, three-quarter view turned to her left, left side profile, and back view. Pose in all four: standing straight and relaxed, arms hanging down at her sides with a little space between arms and waist, both hands fully inside each view, feet slightly apart. Her face is calm and neutral in all four, with relaxed, closed lips. No text, earrings or necklaces.",
      `She is an adult woman. Outfit in all four views: ${BIKINI}.`,
    ].filter(Boolean).join(" ") + direction,
  };
}
