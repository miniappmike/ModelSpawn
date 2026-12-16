/**
 * Vibes shoot: one photo in, a themed shoot out. The writer reads the photo's vibe and aesthetic (never the person in
 * it) and plans VIBE_SHOTS shots of her, each a short photographer's brief. Each brief is then run through Director on
 * Generate: her face sheet and body sheet carry who she is, so the vibe photo itself is never sent to the image model.
 */
import { ANATOMY_WRITER, fence } from "./rules";
import { spiceBrief } from "./variants";
import type { SpiceLevel } from "@/lib/variants-meta";

export interface VibesPromptInput {
  n: number;
  spice?: SpiceLevel;
  /** The person's own direction for the set, optional. */
  note?: string;
  /** Poses used recently, to avoid. */
  recent?: string[];
  /** A fresh handful of pose ideas, for inspiration only. */
  inspo?: string[];
}

/** Camera styles the writer mixes across a set, so one selfie photo never turns into ten selfies (owner rule). */
export const CAMERA_STYLES = [
  "photographer, wide shot",
  "photographer, full body",
  "photographer, low angle",
  "editorial portrait",
  "close-up portrait",
  "street-style candid from across the street",
  "candid from a distance",
  "lifestyle shot from a doorway",
  "over-the-shoulder candid",
  "mirror selfie",
  "selfie",
] as const;

export function vibesPrompt(o: VibesPromptInput): string {
  const { n } = o;
  return `TASK: You are a fashion and lifestyle photographer planning a ${n}-shot photoshoot for a model. The attached photo is ONLY a mood reference: read its VIBE AND AESTHETIC, then plan ${n} new shots of the model that carry that same vibe, each with a different scene, outfit and pose. The model is not the person in the photo. The image model gets her own face and body reference sheets, so who she is comes from those.

READ THE VIBE FIRST
- From the photo, work out the lifestyle and niche it signals (for example gym and wellness creator, quiet luxury traveller, beach girl, cosy homebody, streetwear, old money, nightlife), the styling and outfit language, the colour palette, the kinds of places, the mood and energy, and the light.
- Read only the aesthetic. Never describe or reuse the face, hair, skin, body, tattoos or nails of anyone in the photo: they may be a different person. The photo may also have no person in it at all.
- How the photo was taken is NOT the vibe. A mirror selfie, a phone photo or a flash snapshot does not mean the shoot is selfies or phone photos.
${o.spice ? `\n${spiceBrief(o.spice)}\n` : ""}${o.note ? `\nDIRECTION FROM THE USER (carry it out across the set; it never changes who she is): <<<${fence(o.note)}>>>\n` : ""}
PLAN THE SHOOT
- ${n} shots, every one clearly different from the others: a new place (indoor and outdoor, near and far, spread across the vibe's world), a new outfit that fits the vibe's style and palette, and a new pose.
- CAMERA STYLE: give each shot its own way of being photographed and spread them across the set: photographer shots (wide, full body, low angle), editorial and close-up portraits, street-style and lifestyle candids, over-the-shoulder candids. At most two shots in the whole set are selfies (mirror selfie or arm-out selfie), and only if they suit the vibe.
- SHE IS ALONE IN EVERY SHOT. No other person is in the frame or touching her: no friends, partners, trainers, crowds close to her or hands from outside the frame. A candid is shot from a distance by an unseen photographer; never write "taken by a friend" or anything that puts another person in or near the shot. Background figures, if a place would really have them, are far away, small and out of focus.
- POSES like a photographer directing her, in natural, specific detail: where her weight sits, how her hips and shoulders turn, her head tilt and gaze, what each arm and hand does (left and right), what each leg and foot does, and the expression. Never stiff, generic or catalogue poses.
- ${ANATOMY_WRITER}
- Name the camera height, distance and framing, the lens look, and the light with its source and direction. Real, unretouched photo quality.
- Name every garment with its type, colour, fabric and fit, plus shoes when the feet are in frame and any accessories.
- If the direction or the vibe names a place (a bedroom, a beach, a gym), that shot really takes place there.
- Always an adult woman.
${o.recent?.length ? `- Avoid these recently used poses: ${o.recent.map((p) => fence(p)).join("; ")}.\n` : ""}${o.inspo?.length ? `- For pose inspiration only, never copy: ${o.inspo.join("; ")}.\n` : ""}
WRITING EACH SHOT
- "brief" is the instruction the image writer follows: 3 to 5 sentences of plain prose covering the place, the outfit, the pose limb by limb, the expression, the camera style and framing, and the light. Call her "she". Do not describe her face, eye colour, hair colour, skin tone, body shape or marks: those come from her reference sheets. You may say how her hair is worn (ponytail, slicked back, loose waves).
- "summary" is one short line (at most 16 words) naming the outfit and the scene, for the shot list.

Reply with only JSON:
{"vibe": {"title": "the vibe in at most 6 words, e.g. gym and wellness creator", "summary": "one or two sentences on the aesthetic the set keeps", "tags": ["4 to 6 one or two word tags for the aesthetic"]},
 "shots": [{"title": "2 to 5 word shot name", "camera": "the camera style in at most 5 words", "summary": "...", "pose": "her pose in at most 12 words", "brief": "..."}]}`;
}

export interface VibeRead {
  title: string;
  summary: string;
  tags: string[];
}

export interface VibeShot {
  title: string;
  camera: string;
  summary: string;
  /** Director's direction for this shot (what Generate sends; Director writes the final prompt from it). */
  brief: string;
  pose?: string;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Words that put a second person into a shot; the writer is told not to, and any brief that slips is fixed here. */
const OTHER_PERSON = /\b(?:(?:taken|shot|snapped|photographed|captured)\s+by\s+(?:a|her)\s+(?:friend|boyfriend|girlfriend|partner|bestie|mate|sister)|(?:her|a)\s+(?:friend|boyfriend|girlfriend|partner|bestie|trainer|date)\b)/gi;

/** Reads the writer's reply. Briefs keep her alone in the frame, whatever the writer wrote. */
export function parseVibes(raw: unknown, n: number): { vibe: VibeRead; shots: VibeShot[] } {
  const r = (raw && typeof raw === "object" ? raw : {}) as { vibe?: unknown; shots?: unknown };
  const v = (r.vibe && typeof r.vibe === "object" ? r.vibe : {}) as Record<string, unknown>;
  const vibe: VibeRead = {
    title: str(v.title, 60) || "Her vibe",
    summary: str(v.summary, 400),
    tags: (Array.isArray(v.tags) ? v.tags : []).map((t) => str(t, 28)).filter(Boolean).slice(0, 6),
  };
  const shots = (Array.isArray(r.shots) ? r.shots : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof x.brief === "string" && !!x.brief.trim())
    .slice(0, n)
    .map((x) => {
      const brief = aloneInFrame(str(x.brief, 1400));
      const pose = str(x.pose, 100);
      return {
        title: str(x.title, 48) || "Shot",
        camera: aloneInFrame(str(x.camera, 40)) || "Photographer",
        summary: str(x.summary, 160),
        brief,
        ...(pose ? { pose } : {}),
      };
    });
  if (!shots.length) throw new Error("The model did not plan any shots. Try again.");
  return { vibe, shots };
}

/** Takes another person out of a brief's wording and says she is alone in the frame. */
export function aloneInFrame(text: string): string {
  const cleaned = text.replace(OTHER_PERSON, (m) => (/^(?:taken|shot|snapped|photographed|captured)/i.test(m) ? "taken from a distance" : "")).replace(/\s{2,}/g, " ").trim();
  if (!cleaned || cleaned.length < 60) return cleaned;
  return /\balone in the frame\b/i.test(cleaned) ? cleaned : `${cleaned.replace(/\s*$/, "")} She is alone in the frame.`;
}
