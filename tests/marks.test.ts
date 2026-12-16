import { describe, expect, it } from "vitest";
import { bareLine, identityBlock, marksOf, marksScrub, noTattoos, refRoles, tattooLine } from "@/lib/ai/prompts/lean";
import type { Anchors } from "@/lib/ai/prompts/identity";

const plain: Anchors = { face: "oval face, pale blue-grey eyes", hair: "pink and black split-dye bob", skin: "fair, clear", upper: "slim shoulders", mid: "slim waist", legs: "slim thighs" } as Anchors;
const pierced: Anchors = { ...plain, face: "oval face, small straight nose with a ring in the left nostril" } as Anchors;
const inked: Anchors = { ...plain, skin: "fair, small rose tattoo on left hip", tattooed: true } as Anchors;
const sheets = { roles: ["her face sheet", "her body sheet"], kinds: ["faces", "body"] };

describe("piercings and tattoos only when her sheets show them", () => {
  it("reads them from her sheet words", () => {
    expect(marksOf(plain)).toEqual({ tattoo: false, pierced: false });
    expect(marksOf(pierced)).toEqual({ tattoo: false, pierced: true });
    expect(marksOf({ ...plain, face: "septum ring, thin brows" } as Anchors)?.pierced).toBe(true);
    expect(marksOf(inked)).toEqual({ tattoo: true, pierced: false });
    expect(marksOf(null)).toBeNull();
  });

  it("reads \"no tattoos\" as no tattoos (Jada's case: tattoo lines were added for a tattoo-free model)", () => {
    const jada = { ...plain, skin: "deep warm brown skin with golden undertone, no freckles, no moles, no tattoos" } as Anchors;
    expect(marksOf(jada)).toEqual({ tattoo: false, pierced: false });
    expect(refRoles({ ...sheets, anchors: jada }, ["@image1", "@image2"])).not.toMatch(/tattoo/);
    expect(bareLine(jada)).toBe("Her ears, nose, lips, brows and navel are unpierced.");
    expect(identityBlock(jada)).not.toMatch(/tattoo/i);
    expect(tattooLine(jada)).toBe("");
    for (const skin of ["clear skin, free of tattoos", "tattoo-free, smooth", "un-tattooed", "No visible tattoos or piercings", "smooth skin without any tattoos", "Tattoos: none"])
      expect(marksOf({ ...plain, skin } as Anchors)?.tattoo).toBe(false);
    expect(marksOf({ ...plain, face: "unpierced ears" } as Anchors)?.pierced).toBe(false);
  });

  it("a tattoo-free model's finished prompt never says tattoo", () => {
    const p = [
      "BODY MODIFICATIONS: her tattoos, piercings, scars, birthmarks and moles come only from her references: add none she lacks and copy none from another person or the scene. TATTOOS STAY ON SKIN: her tattoos show only where that patch of skin is bare. Where clothing covers one it stays hidden, never printed, drawn or shown on the fabric.",
      "Her body replaces the original person's completely, with none of that person's tattoos, piercings or marks.",
      "Keep the makeup from @image1 and add no tattoos or piercings she lacks.",
      "EXCLUSIONS: no pale skin, no tattoos, no feet. A rose tattoo on her hip. She smiles.",
    ].join("\n\n");
    const out = noTattoos(p);
    expect(out).not.toMatch(/tattoo/i);
    expect(out).toContain("BODY MODIFICATIONS: her piercings, scars, birthmarks and moles come only from her references");
    expect(out).toContain("with none of that person's piercings or marks.");
    expect(out).toContain("add no piercings she lacks.");
    expect(out).toContain("EXCLUSIONS: no pale skin, no feet. She smiles.");
    expect(out).not.toContain("Where clothing covers one");
    expect(noTattoos("No mention here.")).toBe("No mention here.");
  });

  it("tattoo wording only when the owner set her as tattooed, whatever the reading says", () => {
    const read = { ...plain, skin: "fair, small rose tattoo on left hip, no freckles" } as Anchors;
    expect(marksOf(read)?.tattoo).toBe(false);
    expect(tattooLine(read)).toBe("");
    expect(refRoles({ ...sheets, anchors: read }, ["@image1", "@image2"])).not.toMatch(/tattoo/);
    expect(bareLine(read)).not.toMatch(/tattoo/i);
    expect(identityBlock(read)).not.toMatch(/tattoo/);
    expect(identityBlock(read)).toContain("Skin: fair, no freckles.");
    const set = { ...read, tattooed: true };
    expect(marksOf(set)?.tattoo).toBe(true);
    expect(tattooLine(set)).toMatch(/^Copy her tattoos/);
    expect(identityBlock(set)).toContain("rose tattoo on left hip");
    // Set but the reading saw none (custom tattoos): still copied from her sheets.
    expect(tattooLine({ ...plain, tattooed: true } as Anchors)).toMatch(/^Copy her tattoos/);
  });

  it("never asks the image model for piercings or tattoos she doesn't have", () => {
    const p = refRoles({ ...sheets, anchors: plain }, ["@image1", "@image2"]);
    expect(p).toBe("@image1 is her face sheet: take her exact face and hair. @image2 is her body sheet: take her exact body proportions (bust, waist, hips, glutes, thighs, shoulders).");
    expect(p).not.toMatch(/pierc|tattoo/);
    expect(refRoles({ ...sheets, anchors: null }, ["@image1", "@image2"])).not.toMatch(/pierc|tattoo/);
  });

  it("names them when she has them", () => {
    expect(refRoles({ ...sheets, anchors: pierced }, ["@image1", "@image2"])).toContain("take her exact face, hair and piercings.");
    expect(refRoles({ ...sheets, anchors: inked }, ["@image1", "@image2"])).toContain("shoulders) and tattoos.");
  });

  it("says plainly that she has none, only with a sheet reading", () => {
    expect(bareLine(plain)).toBe("Her ears, nose, lips, brows and navel are unpierced.");
    expect(bareLine(pierced)).toBe("");
    expect(bareLine(inked)).toBe("Her ears, nose, lips, brows and navel are unpierced.");
    expect(bareLine(null)).toBe("");
  });

  it("takes the target's piercings and tattoos out of the written scene when she has none", () => {
    const scene = "Close-up at night on a rooftop, city lights behind. She has a small septum ring, silver ear cuffs and a nose stud. Pink lips, soft smile.\nNo tattoos, no piercings, natural skin.";
    const t = marksScrub(scene, plain);
    expect(t).not.toMatch(/septum|cuff|stud|tattoo|pierc/i);
    expect(t).toContain("Close-up at night on a rooftop, city lights behind.");
    expect(t).toContain("Pink lips, soft smile.");
    expect(t).toContain("natural skin.");
    // Hers stay.
    expect(marksScrub("A nose ring catches the light.", pierced)).toBe("A nose ring catches the light.");
    expect(marksScrub(scene, null)).toBe(scene);
  });
});
