import { z } from "zod";

/**
 * Body fine-tuning on the body sheet step (optional). Each slider stop is a phrase in the prompt; the middle stop (0) and
 * "As photo" add nothing. The panel and the prompt share these sentences, so what the panel shows is what is sent.
 */
export const TUNE_MAX = 3;
export const BUTT_SHAPES = [
  { id: "photo", label: "As photo", words: "" },
  { id: "round", label: "Round", words: "round and full" },
  { id: "heart", label: "Heart", words: "heart-shaped, fuller at the lower curve" },
  { id: "lifted", label: "Lifted", words: "high, lifted and firm" },
  { id: "athletic", label: "Athletic", words: "muscular, with visible definition" },
  { id: "soft", label: "Soft", words: "soft and natural" },
] as const;
export type ButtShape = (typeof BUTT_SHAPES)[number]["id"];

const stop = z.number().int().min(-TUNE_MAX).max(TUNE_MAX).optional();
export const bodyTuneSchema = z.object({
  bust: stop,
  waist: stop,
  butt: stop,
  shape: z.enum(BUTT_SHAPES.map((s) => s.id) as [ButtShape, ...ButtShape[]]).optional(),
});
/** Only what was moved is set. */
export type BodyTune = z.infer<typeof bodyTuneSchema>;
export type TunePart = "bust" | "waist" | "butt";

const HOW = ["", "slightly", "noticeably", "much"];

/** "noticeably fuller", or "" for the middle stop. */
export function tuneWords(part: TunePart, value = 0): string {
  const how = HOW[Math.abs(value)];
  if (!how) return "";
  const way = part === "waist" ? (value < 0 ? "slimmer" : "wider") : value < 0 ? "smaller" : "fuller";
  return `${how} ${way}`;
}

/** One sentence for each thing that was changed. `photos` is their tags ("@image2 @image3"), in the prompt and in the panel alike. */
export function tuneSentences(t: BodyTune, photos: string): string[] {
  const sizes = (["bust", "waist", "butt"] as const).flatMap((p) => {
    const words = tuneWords(p, t[p]);
    return words ? [`Her ${p} is ${words} than in ${photos}.`] : [];
  });
  const shape = BUTT_SHAPES.find((s) => s.id === t.shape)?.words;
  return shape ? [...sizes, `Her butt is ${shape}.`] : sizes;
}
