import { describe, expect, it } from "vitest";
import { describeOnly, onlyWhatSheHas } from "@/lib/ai/prompts/facts";
import { framePrompt, type Anchors, type RefSet } from "@/lib/ai/prompts/identity";
import { identityBlock } from "@/lib/ai/prompts/lean";
import { harness } from "@/lib/ai/prompts/harness";

const anchors = {
  face: "oval face with softly rounded chin, pale blue-grey irises",
  hair: "two-tone split-dye hair, vivid pink on her right side and jet black on her left",
  skin: "fair light skin with neutral-pink undertone, clear complexion, no visible freckles, moles or marks",
  upper: "medium bust",
  mid: "slim defined waist",
  legs: "soft full thighs",
  avoid: ["not all-black or all-pink hair", "not brown or dark eyes"],
} as Anchors;

// The prompt the owner got from Inject on December 24, shortened.
const SAVED = `Use @image1 (her face sheet) and @image2 (her body sheet) as the strict identity reference.

HER LOOK (fixed, the same in every image): Face: ${anchors.face}. Hair: ${anchors.hair}. Skin: ${anchors.skin}. Build: medium bust; slim defined waist; soft full thighs.

SCENE: A young woman at an outdoor ice rink at night, one foot up as she laces a white figure skate.

EXCLUSIONS: no watermarks, captions, stickers or app buttons; no all-black or all-pink hair; no brown or dark eyes; no heavily made-up face; no brand names.

IMAGE QUALITY: a real, unedited photo: CCD colour, sensor grain in the shadows. Skin has natural texture, with visible pores and small imperfections. No smoothing, no glossy, waxy or plastic skin, no beauty filter, no CGI look.

TEXT AND LOGOS: any lettering is clean, legible and correctly spelled; anything else is a plain design. No garbled or made-up text.`;

const NEGATIVE = /\bno\b|\bnot\b|\bnever\b|EXCLUSIONS|strict identity|the same in every image/i;

describe("describeOnly", () => {
  it("leaves only the shot in the prompt the owner reported", () => {
    const t = describeOnly(SAVED);
    expect(t.replace(/^.*\n/, "")).not.toMatch(NEGATIVE);
    for (const kept of ["SCENE: A young woman at an outdoor ice rink", "IMAGE QUALITY: a real, unedited photo", "small imperfections.", "anything else is a plain design.", "Skin: fair light skin with neutral-pink undertone, clear complexion."]) expect(t).toContain(kept);
  });

  it("an old saved prompt is framed with no exclusions and her look said once", () => {
    const R: RefSet = { roles: ["her face sheet", "her body sheet"], kinds: ["faces", "body"], anchors };
    const p = framePrompt("pro", SAVED, R, "", { outfit: "a cream cropped cardigan" });
    expect(p).not.toMatch(NEGATIVE);
    expect(p.split("Her look:")).toHaveLength(2);
    expect(p.split("IMAGE QUALITY:")).toHaveLength(2);
  });

  it("runs on everything a writer returns", () => {
    const r = harness("She sits on a bench.\nExclusions: no watermarks, no blur.", { realism: false, text: false });
    expect(r).toEqual({ text: "She sits on a bench.", fixed: ["removed exclusions"] });
  });

  it("keeps the section after an exclusions list, plain facts and quoted signs", () => {
    expect(describeOnly("SCENE: A bar.\nEXCLUSIONS: no text; no logos.\nLIGHT: Warm lamps.")).toBe("SCENE: A bar.\nLIGHT: Warm lamps.");
    expect(describeOnly("A bar at night. EXCLUSIONS: no text. LIGHT: Warm lamps.")).toBe("A bar at night. LIGHT: Warm lamps.");
    for (const t of ["She wears no shoes. No one else is on the beach.", "Not looking at the lens, her eyes drop.", 'A sign reads "NO TEXT. NO LOGOS." above her.', "She avoids the puddle, her skirt lifted."]) expect(describeOnly(t)).toBe(t);
    expect(describeOnly("A plain tee, no logo, with rolled sleeves.")).toBe("A plain tee, with rolled sleeves.");
  });
});

describe("onlyWhatSheHas", () => {
  it.each([
    [anchors.skin!, "fair light skin with neutral-pink undertone, clear complexion"],
    ["fair, no freckles; small mole on left cheek", "fair, small mole on left cheek"],
    ["olive with no visible moles, freckles across her nose", "olive, freckles across her nose"],
    ["light tan, freckles across her nose", "light tan, freckles across her nose"],
  ])("%s", (from, to) => expect(onlyWhatSheHas(from)).toBe(to));

  it("keeps her look block free of what she lacks", () => {
    expect(identityBlock(anchors)).not.toMatch(/\bno\b|freckles/i);
  });
});
