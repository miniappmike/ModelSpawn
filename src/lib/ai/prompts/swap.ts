/** Direct swap: the fixed prompt that puts her into a photo, with no prompt-writing call before it. */
import { fence, joinTags, OVERLAY_RULE } from "./rules";
import { swapCore, type RefSet } from "./identity";
import { cutAt, marksLine, paragraphs, sentences } from "./lean";

/** @image1 is the target photo; her references follow as @image2 onwards. `extra` is added only if it fits in `plen`. */
export function swapPrompt(R: RefSet, o: { who?: string; extra?: string; frame?: string; clean?: boolean; plen: number }): string {
  const extra = fence(o.extra ?? "").trim();
  let t = swapCore(R, { who: o.who, frame: o.frame, keep: ["pose", "expression", "outfit", "props", "background", "light and shadows", "framing", "camera look"], clean: o.clean });
  if (extra) {
    const room = o.plen - t.length - 2;
    if (room > 20) t += " " + extra.slice(0, room);
  }
  return t.slice(0, o.plen);
}

const one = (s: string | undefined, n: number) =>
  cutAt(
    String(s || "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^none\.?$/i, ""),
    n,
  ).replace(/[.;,\s]+$/, "");

const LEAN_BODY = "entire body likeness (chest, shoulders, waist, hips, glutes and legs)";

/** What a lean swap says besides the recipe: the camera and pose read from the target, and what the version changes. */
export interface LeanSwapOptions {
  who?: string;
  /** The reader's short paragraph: the scene, her whole body (the new pose when `poseChanges`), the camera, the aesthetic. */
  scene?: string;
  /** Where the camera is and the lens look, as read from the target. */
  camera?: string;
  /** The pose as read from the target, or the new pose when `poseChanges`. */
  pose?: string;
  change?: string;
  poseChanges?: boolean;
  outfitChanges?: boolean;
  /** Kept for callers; her hair always comes from her face sheet, so the target's hairstyle is never kept. */
  hairChanges?: boolean;
  clean?: boolean;
}

/**
 * Inject's "Swap into photo", the owner's short recipe: her references lead (@image1 face sheet, @image2 body sheet)
 * and the target photo is the LAST image. One sentence says what to take from each image, one what stays, then the
 * camera and pose in the writer's words, then skin. No identity block: the sheets carry her look.
 */
export function leanSwap(R: RefSet, o: LeanSwapOptions = {}): string {
  const n = R.roles.length;
  const tags = R.roles.map((_, i) => "@image" + (i + 1));
  const target = "@image" + (n + 1);
  const isFace = (k: string) => k === "faces" || k === "front";
  const isBody = (k: string) => k === "body" || k === "side";
  const split = R.kinds.some(isFace) && R.kinds.some(isBody);
  const take = split
    ? joinTags(
        tags.map((t, i) => (isFace(R.kinds[i]) ? `the exact face and hair of ${t} (face reference)` : isBody(R.kinds[i]) ? `the ${LEAN_BODY} of ${t} (body reference)` : `the same woman in ${t}`)),
      )
    : `the exact face, hair and ${LEAN_BODY} of the woman in ${joinTags(tags)}`;
  const who = one(fence(o.who), 60);
  // Her body is the part edit models drop: they swap the face and keep the target's silhouette. So say her build in
  // words (from her body sheet's reading) and say plainly that the figure is redrawn to it, bigger or smaller.
  const bodyTag = tags.find((_, i) => isBody(R.kinds[i])) ?? (R.kinds.length ? "" : joinTags(tags));
  const a = R.anchors;
  const build = a ? [one(a.upper, 80), one(a.mid, 80), one(a.legs, 60)].filter(Boolean).join("; ") : "";
  const prop = a ? one(a.prop, 100) : "";
  const reshape =
    bodyTag &&
    sentences(
      build && `HER BODY (from ${bodyTag}): ${build}.`,
      prop && `Proportions: ${prop}.`,
      `Reshape the figure in ${target} to ${bodyTag}'s size and curves wherever they differ (bust, waist, hips, glutes, thighs).`,
    );
  // No outfit in the keep list: "keep the outfit exactly" held the original person's figure (the clothes trace it), as
  // the owner's tests showed. The same clothes are refitted instead.
  const keep = [!o.poseChanges && "pose", "background", "light", "camera angle", "framing", "image quality"].filter(Boolean).join(", ");
  const scene = one(o.scene, 900);
  const camera = one(o.camera, 320);
  const pose = one(o.pose, 520);
  const change = one(o.change, 600);
  return paragraphs(
    sentences(
      `Replace the person${who ? ` (${who})` : ""} in ${target} (target photo) with ${take}.`,
      "Her body keeps her own real size and shape, bigger or smaller than the original person's.",
      marksLine(R.anchors) || "Remove the original person's tattoos and piercings.",
    ),
    sentences(reshape, !o.outfitChanges && "She wears the same clothes, refitted to her new body."),
    `Keep everything else in ${target} exactly: ${keep}. Ignore the clothing and backgrounds in ${joinTags(tags)}. She appears once.`,
    scene && `${o.poseChanges ? "Scene, with her new pose" : "Scene and pose"}: ${scene}.`,
    camera && `Camera: ${camera}.`,
    pose && `${o.poseChanges ? "New pose" : "Pose"}: ${pose}.`,
    change && `Change: ${change}.`,
    sentences(
      "Realistic, imperfect skin: visible pores, uneven tone, small blemishes and fine body hair. No smooth, glossy or airbrushed skin.",
      o.clean && OVERLAY_RULE,
    ),
  );
}
