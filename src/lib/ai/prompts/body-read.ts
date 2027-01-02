import type { BodyTune } from "@/lib/body-tune";

/**
 * The body sheet's reading of the body photos (see src/lib/body-read.ts). The model only picks from these lists, and
 * the words that reach the image model are ours. Outright size words hold her proportions far better than "the same
 * size as @image2" alone (owner's test, Jan 2).
 */
const WORDS = {
  bust: {
    small: "a small bust",
    medium: "a medium, rounded bust",
    large: "a large, full, round bust",
    very_large: "a very large, full, round bust",
    huge: "an extremely large, full, round bust",
  },
  waist: { very_narrow: "a very narrow waist", narrow: "a narrow waist", medium: "a softly curved waist", full: "a full, thick waist" },
  abs: { defined: "strongly defined abs", visible: "visible abs", flat: "a flat stomach", soft: "a soft stomach" },
  hips: { slim: "slim hips", medium: "gently curved hips", wide: "wide hips", very_wide: "very wide hips" },
  glutes: { small: "small glutes", medium: "rounded glutes", large: "large, round glutes", very_large: "very large, round glutes" },
  thighs: { slim: "slim thighs", medium: "softly curved thighs", thick: "thick thighs", very_thick: "very thick thighs" },
} as const;

/**
 * Size words alone still came out smaller for the largest busts (owner's second real sheet, Jan 2: read as "huge", drawn
 * narrower and much shorter than the photo), so these also say where it sits against the rest of her.
 */
const BUST_PLACE: Partial<Record<string, string>> = {
  very_large: "is wider than her ribcage and stands well forward in side view",
  huge: "is much wider than her ribcage, reaches low on her torso and stands far forward in side view",
};

type Part = keyof typeof WORDS;
export type BodyRead = { [P in Part]?: keyof (typeof WORDS)[P] };
const PARTS = Object.keys(WORDS) as Part[];

export const BODY_READ_PROMPT = (n: number, blend: boolean) =>
  [
    `You are given ${n} body reference photo${n > 1 ? "s" : ""} of ${blend && n > 1 ? "different adult women whose builds are being combined" : "one adult woman"}. Record her build for a character model sheet, the way a tailor would, by choosing one word per part.`,
    ...PARTS.map((p) => `${p}: ${Object.keys(WORDS[p]).join(" | ")}`),
    `${blend && n > 1 ? "For each part, answer for the photo where it is fullest. " : ""}Compare each part with her own shoulders and frame. When a part sits between two words, choose the fuller one (for abs, the more defined one; for waist, the narrower one). Judge the shape through clothing when she is dressed. Use null for a part the photos do not show.`,
    `"adult" is true only when everyone in the photos is clearly an adult.`,
    `Reply with JSON only: {"adult": true, ${PARTS.map((p) => `"${p}": "..."`).join(", ")}}`,
  ].join("\n");

/** Keeps only answers from the lists above. Null when nothing is usable or the person isn't clearly an adult. */
export function parseBodyRead(reply: unknown): BodyRead | null {
  const r = reply as Record<string, unknown> | null;
  if (!r || typeof r !== "object" || r.adult !== true) return null;
  const out: Record<string, string> = {};
  for (const p of PARTS) {
    const v = r[p];
    if (typeof v === "string" && Object.hasOwn(WORDS[p], v)) out[p] = v;
  }
  return Object.keys(out).length ? (out as BodyRead) : null;
}

/** Her size in plain words, e.g. "In every view she has a large bust, ..., as in @image2." A part moved on a slider is left to the slider, and a blend names no waist (as in its size line). */
export function bodyReadSentence(read: BodyRead, tune: BodyTune, tags: string, blend = false): string | null {
  const say = (p: Part) => (read[p] ? (WORDS[p] as Record<string, string>)[read[p] as string] : null);
  const waist = blend || tune.waist ? null : say("waist");
  const abs = say("abs");
  const buttSet = !!tune.butt || (!!tune.shape && tune.shape !== "photo");
  const parts = [
    tune.bust ? null : say("bust"),
    waist && abs ? `${waist} with ${abs}` : waist ?? abs,
    say("hips"),
    buttSet ? null : say("glutes"),
    say("thighs"),
  ].filter((x): x is string => !!x);
  if (!parts.length) return null;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  const place = tune.bust || !read.bust ? undefined : BUST_PLACE[read.bust];
  return `In every view she has ${list}, as in ${tags}.${place ? ` Her bust ${place}, as in ${tags}.` : ""}`;
}
