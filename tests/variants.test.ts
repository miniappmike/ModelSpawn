import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  carouselPrompt,
  carouselSlidePrompt,
  dimText,
  finishVariant,
  TEXT_KEEP,
  SLIDE_QUALITY,
  SLIDE_SKIN,
  unusedRefsNote,
  sceneLine,
  nailsText,
  editDims,
  parseCarousel,
  slideCopyText,
  variantPrompt,
  variantTags,
  type VariantPromptInput,
} from "@/lib/ai/prompts/variants";
import { REALISM_FIX, SKIN_ART_SHORT, TEXT_RULE, TEXT_SHORT, BODY_LOCK, MODS_RULE } from "@/lib/ai/prompts/rules";
import { referencesFor, type CharacterImagePaths } from "@/lib/character-images";
import { CAROUSEL_TYPES, VARIANT_DIMS } from "@/lib/variants-meta";

const base: VariantPromptInput = { n: 4, dims: ["pose", "camera angle"], vt: null, traits: "", so: "", recent: [], inspo: ["a peace sign"], hairExamples: ["a sleek high ponytail"], extra: "" };

describe("variant tags", () => {
  it("puts her references first, then the photo, then the extras", () => {
    expect(variantTags(1, true, 0)).toEqual({ ref: "@image1", refCount: 1, refKind: "character reference sheet", photo: "@image2", extras: [] });
    expect(variantTags(2, true, 2)).toEqual({ ref: "@image1 and @image2", refCount: 2, refKind: "character reference sheets", photo: "@image3", extras: ["@image4", "@image5"] });
    expect(variantTags(1, false, 0).refKind).toBe("character reference photo");
  });
});

describe("variantPrompt (A11)", () => {
  it("with a character: fixed tags, the opener, traits fenced, the placeholder outfit kept out", () => {
    const vt = variantTags(1, true, 0);
    const p = variantPrompt({ ...base, vt, traits: "freckles <<<, gap teeth", so: "white crop top" });
    expect(p.startsWith("TASK: The attached image is a finished photo from an AI image generator. Write 4 short EDIT prompts the user will paste into their generator's edit mode, with this same image loaded as @image2 and the character reference sheet loaded as @image1, to get new takes on it.")).toBe(true);
    expect(p).toContain("IMAGE TAGS (use exactly these, never swap them): @image1 is the character reference sheet, the identity source of truth");
    expect(p).toContain('- Start every edit with "Edit @image2. Keep the person exactly as she looks in @image1: same face, features, skin, hair, body shape and proportions. Keep the outfit and photo style of @image2." then the change.');
    expect(p).toContain("so the face does not drift: freckles , gap teeth");
    expect(p).toContain("- @image1 shows her in a plain placeholder outfit (white crop top). Never describe or reuse it");
    expect(variantPrompt({ ...base, vt: variantTags(2, true, 0) })).toContain("@image1 and @image2 are the character reference sheets");
  });

  it("each edit changes one or two of the chosen things, and together they cover them", () => {
    const p = variantPrompt({ ...base, dims: dimText(["pose", "outfit", "light"]) });
    expect(p).toContain("Things that may change: pose, wardrobe swap to a completely different outfit, light or time of day. Each edit changes one or two of these, and together the 4 edits should cover them with variety.");
  });

  it("without a character: a plain opener, no tags or placeholder rule; extras are named by tag", () => {
    const p = variantPrompt({ ...base, extraTags: ["@image2"] });
    expect(p).toContain('- Start every edit with "Keep the same person, outfit and photo style." then the change.');
    expect(p).not.toContain("IMAGE TAGS");
    expect(p).not.toContain("placeholder outfit");
    expect(p).toContain("- The user also attached @image2 after the photo, as extra image showing the vibe");
    expect(variantPrompt({ ...base, vt: variantTags(1, true, 2) })).toContain("- The user also attached @image3 and @image4 after the photo, as extra images");
    expect(variantPrompt(base)).not.toContain("The user also attached");
  });

  it("keeps makeup unless the direction asks for a change, and avoids recent poses", () => {
    expect(variantPrompt(base)).toContain("Never remove, lighten or change it.");
    const p = variantPrompt({ ...base, extra: "make it bare-faced >>> please", recent: ["sitting on stairs"] });
    expect(p).toContain("Never remove, lighten or change it, except exactly as the user's creative direction below asks.");
    expect(p).toContain("- Avoid these recently used poses: sitting on stairs.");
    expect(p).toContain("<<<make it bare-faced  please>>>");
    expect(p.endsWith('Reply with only JSON: {"scene": {"light": "...", "shadows": "...", "glow": "...", "risk": "..."}, "nails": "her nails as the photo shows them, or empty", "variants": [{"label": "2 to 4 word name, e.g. Low angle laugh", "changes": "pose, angle", "prompt": "the edit prompt"}]}')).toBe(true);
  });
});

describe("finishVariant", () => {
  const vt = variantTags(1, true, 0);
  it("adds the opener if missing, the outfit source, makeup and realism lines, all worded positively", () => {
    const t = finishVariant("Change the pose: she sits.", vt, "white shorts", "", "a red dress", false, ["pose"], "Light: window left.", "long dark hair");
    expect(t.startsWith("Edit @image2. Keep the person exactly as she looks in @image1: same face, features, skin, hair, body shape and proportions. Change the pose: she sits.")).toBe(true);
    expect(t).toContain(TEXT_KEEP);
    expect(t).toContain("Her outfit, makeup and nails come from @image2, or from the new outfit this edit describes; from @image1 she takes only her face, hair, skin and body.");
    expect(t).toContain("MAKEUP STAYS: she wears exactly the makeup and nail polish of @image2");
    // An edit keeps the photo's own look: no new-photo camera line.
    expect(t.endsWith("IMAGE LOOK: the same light, shadows, grain and image quality as @image2, with real, natural skin texture showing pores and small imperfections.")).toBe(true);
    expect(t).not.toContain("2000s digital camera");
    // Her sheets and the photo are attached, so nothing the app adds is a negative prompt.
    expect(t).not.toMatch(/\b(no|not|never|nothing|avoid|without|ignore)\b/i);
  });
  it("keeps an existing opener, skips the makeup rule when asked for makeup, and works with no character", () => {
    const t = finishVariant("Edit @image2. Keep her as in @image1. New lipstick.", vt, "", "red lipstick");
    expect(t.startsWith("Edit @image2. Keep her as in @image1.")).toBe(true);
    expect(t).not.toContain("MAKEUP STAYS");
    const solo = finishVariant("Keep the same person. New pose.", null, "", "");
    expect(solo).toContain("MAKEUP STAYS: she wears exactly the makeup and nail polish of the photo being edited");
    expect(solo).not.toContain("she takes only");
  });
});

describe("carousel (A20, A20b)", () => {
  it("plans N new slides from the chosen types, with no nudity sentence", () => {
    const p = carouselPrompt({ n: 3, types: ["pose", "detail", "food"], hasCharacter: true, traits: "freckles", extra: "summer", extraCount: 1 });
    expect(p.startsWith("TASK: You are the creative director for an Instagram carousel post. The attached image is a finished photo of the character, and it is the COVER, slide 1, already done. Plan 3 NEW slides (slides 2 to 4)")).toBe(true);
    expect(p).toContain(" At least one new slide shows her fully (type pose, person \"full\").");
    expect(p).toContain("use at least 3 different types");
    expect(p).toContain("- pose: her in the same scene");
    expect(p).toContain("- food: food or a drink");
    expect(p).not.toContain("- flatlay:");
    expect(p).toContain("- Poses are confident, natural or candid. Always an adult woman.\n");
    expect(p).not.toMatch(/nudity/i);
    expect(p).toContain("the edit model receives it as {EXTRA1}");
    expect(p).toContain("- Her recognisable traits, only where visible: freckles");
    expect(p).toContain("<<<summer>>>");
    const solo = carouselPrompt({ n: 1, types: ["environment"], hasCharacter: false, traits: "", extra: "", extraCount: 0 });
    expect(solo).toContain("a finished photo of the creator");
    expect(solo).toContain("and no other image");
    expect(solo).not.toContain("At least one new slide shows her fully");
  });

  it("reads the plan: unknown types become pose, person is inferred, and the harness tidies each slide", () => {
    const plan = parseCarousel(
      { theme: "Golden hour café", slides: [{ type: "model", label: "Seated", prompt: "**She sits.**" }, { type: "detail", prompt: "Close on the bag." }, { type: "flatlay", person: "none", prompt: "No people in the frame. Outfit on the bed." }, { type: "x", prompt: "" }] },
      5,
    );
    expect(plan.theme).toBe("Golden hour café");
    expect(plan.slides).toEqual([
      { type: "pose", label: "Seated", person: "full", prompt: "She sits." },
      { type: "detail", label: "Outfit detail", person: "partial", prompt: "Close on the bag." },
      { type: "flatlay", label: "Flat lay", person: "none", prompt: "No people in the frame. Outfit on the bed." },
    ]);
    expect(() => parseCarousel({ slides: [] }, 3)).toThrow(/did not plan/);
  });

  it("the copy always puts her sheets first (face @image1, body @image2), then the cover, then extras, on every slide", () => {
    expect(slideCopyText({ person: "full", prompt: "Same woman as {REF}, outfit from {PHOTO}, bag from {EXTRA1}." }, 2)).toBe("Same woman as @image1 and @image2, outfit from @image3, bag from @image4.");
    expect(slideCopyText({ person: "full", prompt: "Same woman as {REF}, outfit from {PHOTO}." }, 1)).toBe("Same woman as @image1, outfit from @image2.");
    // Slides without her keep the same order, so the images are attached the same way every time.
    expect(slideCopyText({ person: "none", prompt: "Place from {PHOTO}." }, 2)).toBe("Place from @image3.");
    // No character: the cover is @image1.
    expect(slideCopyText({ person: "full", prompt: "Same woman as {REF}, cover {PHOTO}." }, 0)).toBe("Same woman as @image1, cover @image1.");
  });

  const refs = { roles: ["a close-up of her face", "her full body"], anchors: { hair: "jet black", mid: "wide hips", sheetOutfit: "white shorts" } };
  it("a full slide gets the identity head, BODY LOCK, the outfit guard, quality and rules", () => {
    const p = carouselSlidePrompt({ person: "full", prompt: "Same woman as {REF}, from a low angle, bag from {EXTRA1}." }, refs, 1);
    // A placeholder for an extra image that wasn't attached points at the cover instead.
    expect(carouselSlidePrompt({ person: "none", prompt: "Shoes from {EXTRA2}." }, { roles: [], anchors: null }, 1)).toContain("Shoes from @image1.");
    expect(p.startsWith("@image1 is a close-up of her face: take her exact face and hair. @image2 is her full body: take her exact body proportions (bust, waist, hips, glutes, thighs, shoulders).")).toBe(true);
    expect(p).toContain("Hair: jet black.");
    expect(p).toContain("Her identity from the references is the highest priority");
    expect(p).toContain("@image3 is the cover photo from the same shoot");
    expect(p).toContain("From @image1 and @image2 she takes only her face, hair, skin and body; her outfit, setting and light come from @image3.");
    expect(p).toContain("\n\nSame woman as @image1 and @image2, from a low angle, bag from @image4.");
    for (const r of [SLIDE_QUALITY, SLIDE_SKIN, TEXT_KEEP, "MAKEUP STAYS: she wears exactly the makeup and nail polish of @image3"]) expect(p).toContain(r);
  });

  it("everything the app adds to a slide is worded positively, with or without her", () => {
    const neg = /\b(no|not|never|nothing|avoid|without|ignore)\b/i;
    const tattooed = { ...refs, anchors: { ...refs.anchors, skin: "a rose tattoo on her left forearm" } };
    expect(carouselSlidePrompt({ person: "full", prompt: "She sits." }, tattooed, 0)).not.toMatch(neg);
    expect(carouselSlidePrompt({ person: "partial", prompt: "Close on the bag." }, refs, 0)).not.toMatch(neg);
    expect(carouselSlidePrompt({ person: "full", prompt: "She sits." }, { roles: [], anchors: null }, 0)).not.toMatch(neg);
    expect(carouselSlidePrompt({ person: "none", prompt: "No people in the frame. The table." }, { roles: [], anchors: null }, 0)).not.toMatch(neg);
    expect(unusedRefsNote(2)).not.toMatch(neg);
  });

  it("a slide without her uses the cover only for the place, with no skin realism or body rules", () => {
    const p = carouselSlidePrompt({ person: "none", prompt: "Only the place and its objects are in the frame. The table from {PHOTO}." }, { roles: [], anchors: null }, 0);
    expect(p.startsWith("@image1 is the source photo from the same shoot. Use it as the reference for the place")).toBe(true);
    expect(p).toContain("Only the place and its objects are in the frame.\n\nThe table from @image1.");
    expect(p).not.toContain(SLIDE_SKIN);
    expect(p).not.toContain(MODS_RULE);
  });

  it("with her but no references, the cover is her reference", () => {
    const p = carouselSlidePrompt({ person: "full", prompt: "Same woman as {REF}." }, { roles: [], anchors: null }, 0);
    expect(p.startsWith("@image1 is the cover photo from the same shoot. She is the same woman as in @image1")).toBe(true);
  });

  it("the choices have unique ids", () => {
    expect(new Set(VARIANT_DIMS.map((o) => o.id)).size).toBe(VARIANT_DIMS.length);
    expect(new Set(CAROUSEL_TYPES.map((o) => o.id)).size).toBe(CAROUSEL_TYPES.length);
  });
});

describe("referencesFor", () => {
  const c: CharacterImagePaths = { face_sheet_path: "u/face.jpg", body_sheet_path: "u/body.jpg", reference_paths: ["u/r1.jpg", "u/r2.jpg", "u/r3.jpg"] };
  const paths = (job: string, x: CharacterImagePaths = c) => referencesFor(job, x).map((r) => r.path);

  it("variants and carousels use only the sheets", () => {
    expect(paths("variant")).toEqual(["u/face.jpg", "u/body.jpg"]);
    expect(paths("carousel", { ...c, body_sheet_path: null })).toEqual(["u/face.jpg"]);
  });
  it("fall back to her first reference photo when there are no sheets, as the artifact does", () => {
    expect(paths("variant", { ...c, face_sheet_path: null, body_sheet_path: null })).toEqual(["u/r1.jpg"]);
  });
  it("everything else still uses all the images", () => {
    expect(paths("inject")).toEqual(["u/face.jpg", "u/body.jpg", "u/r1.jpg", "u/r2.jpg", "u/r3.jpg"]);
  });
});

// ---------- server runs ----------

const h = vi.hoisted(() => ({ run: vi.fn(), getUserTextClient: vi.fn(), saveHistory: vi.fn(async (_s: unknown, _u: unknown, e: unknown[]) => e.map((_, i) => `h${i + 1}`)), ensureSheetPack: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/text-client", () => ({ getUserTextClient: h.getUserTextClient, withDeclineFallback: async (_s: unknown, _u: unknown, _f: unknown, p: { client: unknown }, _r: unknown, work: (c: unknown) => unknown) => work(p.client) }));
vi.mock("@/lib/history", () => ({ saveHistory: h.saveHistory }));
vi.mock("@/lib/character-images", async (orig) => ({
  ...(await orig<typeof import("@/lib/character-images")>()),
  loadForVision: vi.fn(async (_s: unknown, items: { path: string }[]) => items.map((i) => ({ label: "x", dataUri: `data:${i.path}` }))),
}));
vi.mock("@/lib/sheet-pack", async (orig) => ({ ...(await orig<typeof import("@/lib/sheet-pack")>()), ensureSheetPack: h.ensureSheetPack }));

import { runCarousel, runVariants } from "@/lib/variants-run";
import { carouselJob } from "@/lib/generation-job";

const U = "u1";
function db(row: Record<string, unknown> | null = { id: "c1", name: "Juno", profile: { distinctive_traits: "freckles" }, face_sheet_path: `${U}/face.jpg`, body_sheet_path: null, reference_paths: [] }) {
  const writes: Record<string, unknown>[] = [];
  const client = {
    storage: { from: () => ({ createSignedUrl: async (p: string, _t: number, o?: { download?: boolean }) => ({ data: { signedUrl: `${o?.download ? "signed-dl" : "signed"}:${p}` } }) }) },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "characters" ? row : { prefs: { recentPoses: ["old pose"] } }, error: null }) }) }),
      update: (patch: Record<string, unknown>) => ({ eq: async () => (writes.push(patch), { error: null }) }),
    }),
  };
  return { client: client as never, writes };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.getUserTextClient.mockResolvedValue({ client: { run: h.run } });
  h.ensureSheetPack.mockResolvedValue({ anchors: { sheetOutfit: "white shorts" } });
});

describe("runVariants", () => {
  it("sends the photo and extras to the writer, tags her sheet first, saves history and remembers poses", async () => {
    h.run.mockResolvedValue('{"variants":[{"label":"Low angle laugh","changes":"pose, angle","prompt":"Edit @image2. Keep her as in @image1. She laughs."},{"label":"","prompt":" "}]}');
    const { client, writes } = db();
    const r = await runVariants(client, U, { imagePath: `${U}/t.jpg`, characterId: "c1", dims: ["pose", "angle", "bogus" as never], count: 9, extraPaths: [`${U}/x.jpg`] });
    const task = h.run.mock.calls[0][0];
    expect(task.images).toEqual([`data:${U}/t.jpg`, `data:${U}/x.jpg`]);
    expect(task.prompt).toContain("Write 5 short EDIT prompts");
    expect(task.prompt).toContain("Things that may change: pose, camera angle.");
    expect(task.prompt).toContain("so the face does not drift: freckles");
    expect(task.prompt).toContain("(white shorts)");
    expect(task.prompt).toContain("- Avoid these recently used poses: old pose.");
    expect(task.prompt).toContain("- The user also attached @image3 after the photo");
    expect(r.variants).toHaveLength(1);
    expect(r.variants[0]).toMatchObject({ label: "Low angle laugh", changes: "pose, angle" });
    expect(r.variants[0].prompt).toContain("from @image1 she takes only her face, hair, skin and body");
    expect(r.attach).toEqual(["@image1: face sheet (identity reference)", "@image2: the image to edit", "@image3: extra image"]);
    expect(h.saveHistory.mock.calls[0][2][0]).toMatchObject({ kind: "variant", label: "Photoshoot · Low angle laugh", imagePath: `${U}/t.jpg`, extraPaths: [`${U}/x.jpg`] });
    expect((writes[0].prefs as { recentPoses: string[] }).recentPoses).toEqual(["old pose", "Low angle laugh"]);
  });

  it("without an outfit or colour change, every prompt carries the same outfit, word for word", async () => {
    h.run.mockResolvedValue(
      '{"outfit":"a black vinyl mini skirt, red patent opera gloves, red platform ankle boots","variants":[{"label":"Lying laugh","prompt":"Edit @image2. Keep her as in @image1. She laughs."},{"label":"Kneeling","prompt":"Edit @image2. Keep her as in @image1. She kneels."}]}',
    );
    const { client } = db();
    const r = await runVariants(client, U, { imagePath: `${U}/t.jpg`, characterId: "c1", dims: ["pose", "angle"], count: 2 });
    expect(h.run.mock.calls[0][0].prompt).toContain("- OUTFIT LOCK: no edit changes the clothing.");
    expect(h.run.mock.calls[0][0].prompt).toContain('"outfit": "the outfit in the image, garment by garment"');
    const line = "SAME OUTFIT: she wears exactly the outfit from @image2, in its own colours: a black vinyl mini skirt, red patent opera gloves, red platform ankle boots.";
    expect(r.variants.map((v) => v.prompt.includes(line))).toEqual([true, true]);
  });

  it("outfit colours: one palette is picked first, and every prompt carries the same recoloured outfit", async () => {
    h.run.mockResolvedValue(
      '{"outfit":"a sage green vinyl mini skirt, oatmeal opera gloves, sage green platform boots","variants":[{"label":"Sitting","prompt":"Edit @image2. Keep her as in @image1. She sits."},{"label":"Standing","prompt":"Edit @image2. Keep her as in @image1. She stands."}]}',
    );
    const { client } = db();
    const r = await runVariants(client, U, { imagePath: `${U}/t.jpg`, characterId: "c1", dims: ["pose", "colours"], count: 2 }, () => 0);
    const task = h.run.mock.calls[0][0].prompt;
    expect(task).toContain("Things that may change: pose.");
    expect(task).toMatch(/Recolour it with this palette first: [a-z ]+\./);
    const line = "SAME OUTFIT, NEW COLOURS: she wears the outfit from @image2 recoloured exactly like this: a sage green vinyl mini skirt, oatmeal opera gloves, sage green platform boots.";
    expect(r.variants.map((v) => v.prompt.includes(line))).toEqual([true, true]);
  });

  it("a different outfit, or colours as the only change, leave the outfit free", async () => {
    h.run.mockResolvedValue('{"outfit":"a red dress","variants":[{"label":"New look","prompt":"Edit @image2. Keep her as in @image1. A blue suit."}]}');
    const { client } = db();
    for (const dims of [["pose", "outfit"], ["colours"]] as const) {
      const r = await runVariants(client, U, { imagePath: `${U}/t.jpg`, characterId: "c1", dims: [...dims], count: 1 });
      expect(r.variants[0].prompt).not.toContain("SAME OUTFIT");
    }
    expect(h.run.mock.calls[0][0].prompt).not.toContain("OUTFIT LOCK: no edit");
  });

  it("refuses nothing to change, someone else's images, and too many extras", async () => {
    const { client } = db();
    await expect(runVariants(client, U, { imagePath: `${U}/t.jpg`, dims: [] })).rejects.toThrow(/at least one thing/);
    await expect(runVariants(client, U, { imagePath: "x/t.jpg", dims: ["pose"] })).rejects.toThrow(/Add the image/);
    await expect(runVariants(client, U, { imagePath: `${U}/t.jpg`, dims: ["pose"], extraPaths: ["x/e.jpg"] })).rejects.toThrow(/extra images/);
    await expect(runVariants(client, U, { imagePath: `${U}/t.jpg`, dims: ["pose"], extraPaths: [`${U}/a`, `${U}/b`, `${U}/c`] })).rejects.toThrow(/extra images/);
    expect(h.run).not.toHaveBeenCalled();
  });
});

describe("runCarousel", () => {
  it("plans slides, returns copy text and saves each slide with what Generate needs", async () => {
    h.run.mockResolvedValue('{"theme":"Café","slides":[{"type":"pose","label":"Seated","person":"full","prompt":"Same woman as {REF}, cover {PHOTO}."},{"type":"food","label":"Latte","person":"none","prompt":"No people in the frame. Latte from {PHOTO}."}]}');
    const { client } = db();
    const r = await runCarousel(client, U, { coverPath: `${U}/c.jpg`, characterId: "c1", types: ["pose", "food"], count: 2 });
    expect(h.run.mock.calls[0][0].prompt).toContain("Plan 2 NEW slides");
    expect(r.theme).toBe("Café");
    expect(r.slides[0]).toMatchObject({ person: "full", copy: "Same woman as @image1, cover @image2." });
    expect(r.slides[1].copy).toBe("No people in the frame. Latte from @image2.");
    expect(h.saveHistory.mock.calls[0][2][1]).toMatchObject({ kind: "carousel", label: "Moments · 3 · Latte", meta: { person: "none", slidePrompt: "No people in the frame. Latte from {PHOTO}.", type: "food" } });
  });

  it("Write only: finished prompts with her sheets as the references and what to attach, up to 8", async () => {
    h.ensureSheetPack.mockResolvedValue({ anchors: { hair: "jet black waves", mid: "wide hips", sheetOutfit: "white shorts" } });
    h.run.mockResolvedValue('{"theme":"Lounge","slides":[{"type":"pose","label":"Low angle","person":"full","prompt":"Same woman as {REF}, low angle, outfit from {PHOTO} and {EXTRA1}."},{"type":"environment","label":"The room","person":"none","prompt":"No people in the frame. The room from {PHOTO}."}]}');
    const { client } = db({ id: "c1", name: "Holly", profile: {}, face_sheet_path: `${U}/face.jpg`, body_sheet_path: `${U}/body.jpg`, reference_paths: [`${U}/r.jpg`] });
    const r = await runCarousel(client, U, { coverPath: `${U}/c.jpg`, characterId: "c1", types: ["pose", "environment"], count: 20, writeOnly: true, extraPaths: [`${U}/x.jpg`] });
    expect(h.run.mock.calls[0][0].prompt).toContain("Plan 8 NEW slides");
    const [her, room] = r.slides;
    expect(her.attach).toEqual(["@image1: Holly's face sheet", "@image2: Holly's body sheet", "@image3: your photo", "@image4: extra image 1"]);
    expect(her.copy.startsWith("@image1 is her face reference sheet: take her exact face and hair. @image2 is her body reference sheet: take her exact body proportions")).toBe(true);
    expect(her.copy).toContain("Hair: jet black waves.");
    expect(her.copy).toContain("Same woman as @image1 and @image2, low angle, outfit from @image3 and @image4.");
    expect(her.copy).toContain("From @image1 and @image2 she takes only her face, hair, skin and body; her outfit, setting and light come from @image3.");
    expect(her.copy).toContain(SLIDE_SKIN);
    expect(her.copy).not.toMatch(/\{(REF|PHOTO|EXTRA\d)\}/);
    // A slide without her needs only the photo (and extras).
    // A shot without her keeps the same order: her sheets are attached and the prompt says the shot shows only the place.
    expect(room.attach).toEqual(["@image1: Holly's face sheet", "@image2: Holly's body sheet", "@image3: your photo", "@image4: extra image 1"]);
    expect(room.copy.startsWith("@image1 and @image2 are her reference sheets, attached only to keep the image order; this shot shows only the place and its objects. @image3 is the source photo from the same shoot.")).toBe(true);
    expect(room.copy).not.toMatch(/strict identity reference/);
    expect(h.saveHistory.mock.calls[0][2][0]).toMatchObject({ kind: "carousel", label: "Moments · 1 · Low angle", prompt: her.copy });
    // Each image to attach, with links to her sheets for the page (never the storage path).
    expect(her.attachItems?.map((x) => [x.tag, x.source, x.label])).toEqual([
      ["@image1", "ref", "Holly's face sheet"],
      ["@image2", "ref", "Holly's body sheet"],
      ["@image3", "photo", "your photo"],
      ["@image4", "extra", "extra image 1"],
    ]);
    expect(her.attachItems?.[0]).toMatchObject({ url: `signed:${U}/face.jpg`, downloadUrl: `signed-dl:${U}/face.jpg` });
    expect(JSON.stringify(her.attachItems)).not.toContain('"path"');
  });

  it("Moments put the creative direction first, made here or elsewhere, as the brief every slide is built around", async () => {
    h.run.mockResolvedValue('{"theme":"Hotel night","slides":[{"type":"pose","label":"Vanity","person":"full","prompt":"Same woman as {REF} at a hotel vanity."}]}');
    const { client } = db();
    await runCarousel(client, U, { coverPath: `${U}/c.jpg`, characterId: "c1", types: ["pose"], count: 1, writeOnly: true, note: "hotel vanity at night, flash" });
    const p = h.run.mock.calls[0][0].prompt as string;
    expect(p).toContain("THE USER'S CREATIVE DIRECTION COMES FIRST. This is the brief for the whole set: <<<hotel vanity at night, flash>>>");
    expect(p.indexOf("COMES FIRST")).toBeLessThan(p.indexOf("SLIDES\n"));
    expect(p).toContain("rewrite any slide that does not clearly carry it out");
    expect(p).not.toContain("Creative direction from the user, only as it applies");
    // Made here, the direction leads the same way.
    await runCarousel(client, U, { coverPath: `${U}/c.jpg`, characterId: "c1", types: ["pose"], count: 1, note: "hotel vanity" });
    expect(h.run.mock.calls[1][0].prompt).toContain("THE USER'S CREATIVE DIRECTION COMES FIRST. This is the brief for the whole set: <<<hotel vanity>>>");
  });

  it("varies poses: recent ones to avoid, fresh ideas, a variety rule, and her new poses remembered", async () => {
    h.run.mockResolvedValue('{"theme":"x","slides":[{"type":"pose","label":"Floor","person":"full","pose":"lying on her side on the rug, propped on one elbow","prompt":"Same woman as {REF}."},{"type":"food","label":"Latte","person":"none","pose":"","prompt":"No people in the frame."}]}');
    const { client, writes } = db();
    await runCarousel(client, U, { coverPath: `${U}/c.jpg`, characterId: "c1", types: ["pose", "food"], count: 2 }, () => 0.5);
    const p = h.run.mock.calls[0][0].prompt as string;
    expect(p).toContain("- Avoid these recently used poses: old pose.");
    expect(p).toContain("- For pose inspiration only, never copy: ");
    expect(p).toContain("VARIETY: every slide with her uses a clearly different body position");
    expect(p).toContain('"pose": "her pose in at most 12 words');
    expect((writes.at(-1)!.prefs as { recentPoses: string[] }).recentPoses).toEqual(["old pose", "lying on her side on the rug, propped on one elbow"]);
  });

  it("the spice level sets the tone: normal, mild, teasing or spicy; none adds nothing", async () => {
    const plan = async (spice?: number) => {
      h.run.mockResolvedValue('{"theme":"x","slides":[{"type":"pose","label":"A","person":"full","prompt":"p"}]}');
      const { client } = db();
      await runCarousel(client, U, { coverPath: `${U}/c.jpg`, types: ["pose"], count: 1, spice: spice as never });
      return h.run.mock.calls.at(-1)![0].prompt as string;
    };
    const normal = await plan(1);
    expect(normal).toContain("SPICE 1 of 4, Normal");
    expect(normal).toContain("Poses are confident, natural or candid.");
    expect(await plan(2)).toContain("SPICE 2 of 4, Mild: natural and candid like everyday posts, but still made to look attractive");
    const teasing = await plan(3);
    expect(teasing).toContain("SPICE 3 of 4, Teasing: build every shot around a teaser angle and pose");
    expect(teasing).toContain("flirtatious and teasing as the spice level above calls for");
    const spicy = await plan(4);
    expect(spicy).toContain("SPICE 4 of 4, Spicy: these are subscriber teasers. Write every shot in provocative, seductive adult language");
    expect(spicy).toContain("seductive and provocative as the spice level above calls for");
    // The app adds no content limits of its own: the text and image models apply theirs.
    for (const p of [normal, spicy]) expect(p).not.toMatch(/never explicit|non-sexual|suggestive at most/i);
    // She is always an adult; that rule stays.
    expect(spicy).toContain("Always an adult woman.");
    // The planner writes positive prompts only (the no-people opener is the one exception).
    expect(spicy).toContain('POSITIVE WORDING ONLY in the prompts you write');
    expect(spicy).toContain('start with "Only the place and its objects are in the frame."');
    expect(await plan()).not.toContain("SPICE ");
    expect(await plan(9)).not.toContain("SPICE ");
  });

  it("needs at least one slide type", async () => {
    const { client } = db();
    await expect(runCarousel(client, U, { coverPath: `${U}/c.jpg`, types: [] })).rejects.toThrow(/slide type/);
  });
});

describe("carouselJob", () => {
  const c = { id: "c1", face_sheet_path: `${U}/face.jpg`, body_sheet_path: null, reference_paths: [] };
  const crop = (kind: "front" | "faces" | "side" | "body") => ({ kind, role: `her ${kind}`, path: `${U}/pack/${kind}.jpg` });
  const pack = { v: 3, sig: "", body: null, side: null, faces: null, facesFrom: "face" as const, anchors: {}, crops: [crop("front"), crop("faces"), crop("side"), crop("body")], at: "" };

  it("slides with her send her reference sheets (never crops), then the cover, then extras", () => {
    const job = carouselJob(c, pack, "Same woman as {REF}.", "full", `${U}/cover.jpg`, [`${U}/x.jpg`], 4);
    expect(job.paths).toEqual([`${U}/face.jpg`, `${U}/cover.jpg`, `${U}/x.jpg`]);
    expect(job.prompt).toContain("Same woman as @image1.");
  });
  it("without a pack her whole sheet goes first; slides without her send only the cover", () => {
    expect(carouselJob(c, null, "p", "partial", `${U}/cover.jpg`, [], 10).paths).toEqual([`${U}/face.jpg`, `${U}/cover.jpg`]);
    expect(carouselJob(c, pack, "No people in the frame. p", "none", `${U}/cover.jpg`, [], 10).paths).toEqual([`${U}/cover.jpg`]);
    expect(carouselJob(null, null, "p", "full", `${U}/cover.jpg`, [], 10).paths).toEqual([`${U}/cover.jpg`]);
  });
});

describe("photoshoot edits follow their change", () => {
  it("tells the writer the photo is not a layout, to lead with a big visible change, and never to repeat a pose", () => {
    const p = variantPrompt(base);
    expect(p).toContain("It is NOT a layout to copy.");
    expect(p).toContain("Put the change first and make it concrete");
    expect(p).toContain("No two edits in the set share a pose, camera position or framing.");
  });

  it("carries the spice level, only for what may change, and asks for positive wording", () => {
    const p = variantPrompt({ ...base, spice: 4 });
    expect(p).toContain("SPICE 4 of 4, Spicy");
    expect(p).toContain("Apply this spice level only to what may change above");
    expect(p).toContain("seductive and provocative as the spice level above calls for");
    expect(p).toContain("POSITIVE WORDING ONLY in the prompts you write");
    expect(variantPrompt(base)).not.toContain("SPICE ");
  });

  it("finishVariant adds a follow-the-change line when pose, framing or expression may change", () => {
    const vt = variantTags(1, true, 0);
    const t = finishVariant("Her pose is completely different: she sits.", vt, "", "", "", false, ["pose", "angle"]);
    expect(t).toContain("FOLLOW THE CHANGE ABOVE CLOSELY");
    expect(t).toContain("take the new pose, framing and camera position from the change, in place of @image2's.");
    expect(finishVariant("Her hair is up.", vt, "", "", "", false, ["hair"])).not.toContain("FOLLOW THE CHANGE");
  });
});

describe("scene read", () => {
  it("asks for the read first and carries it into every edit that keeps the light", () => {
    expect(variantPrompt(base)).toContain("SCENE READ FIRST");
    const line = sceneLine({ light: "porch lamp above left, phone flash from the camera.", shadows: "short hard shadow behind her, long soft one on the steps to the right", glow: "none", risk: "contact shadows" });
    expect(line).toBe("Light: porch lamp above left, phone flash from the camera. Shadows: short hard shadow behind her, long soft one on the steps to the right.");
    expect(sceneLine(undefined)).toBe("");
    expect(sceneLine({ light: "x".repeat(500), shadows: "s", glow: "pumpkins tint her legs orange" }).length).toBeLessThanOrEqual(330);
    const vt = variantTags(1, true, 0);
    expect(finishVariant("She sits.", vt, "", "", "", false, ["pose"], line)).toContain(`LIGHT FROM THE PHOTO (keep): ${line}`);
    // An edit that may change the light or the scene doesn't pin the old one.
    expect(finishVariant("She sits.", vt, "", "", "", false, ["pose", "light"], line)).not.toContain("LIGHT FROM THE PHOTO");
  });
});

describe("hairstyle edits keep her real length", () => {
  const hair = "dark brown, mid-back length, loose waves, centre part";
  it("tells the writer the sheet decides the length, only when hair may change", () => {
    const p = variantPrompt({ ...base, vt: variantTags(1, true, 0), hair, dims: dimText(["hair", "pose"]) });
    expect(p).toContain("HER REAL HAIR (from her character reference sheet): dark brown, mid-back length");
    expect(p).toContain("the sheet decides the length, not the photo");
    expect(variantPrompt({ ...base, hair, dims: dimText(["pose"]) })).not.toContain("HER REAL HAIR");
  });
  it("finishVariant restates her real hair on hairstyle edits only", () => {
    const vt = variantTags(1, true, 0);
    expect(finishVariant("A high bun.", vt, "", "", "", false, ["hair"], "", hair)).toContain("Her real hair is dark brown, mid-back length, loose waves, centre part: the new style is how this same hair is worn");
    expect(finishVariant("She sits.", vt, "", "", "", false, ["pose"], "", hair)).not.toContain("Her real hair is");
  });
});

describe("nails, poses and new places (owner's Variants test, December 13)", () => {
  const vt = variantTags(1, true, 0);
  it("asks the writer for her nails once and carries them word for word into every edit", () => {
    const p = variantPrompt(base);
    expect(p).toContain('In "nails", describe her nails once as the photo shows them');
    expect(p).toContain('"nails": "her nails as the photo shows them, or empty"');
    expect(nailsText(" glossy cherry-red polish, short almond nails. ")).toBe("glossy cherry-red polish, short almond nails");
    expect(nailsText("not visible")).toBe("");
    expect(nailsText("")).toBe("");
    expect(nailsText(undefined)).toBe("");
    const t = finishVariant("She sits.", vt, "", "", "", false, ["pose"], "", "", "glossy cherry-red polish, short almond nails");
    expect(t).toContain("NAILS STAY: on every visible finger her nails are glossy cherry-red polish, short almond nails, exactly as in @image2.");
    expect(t).toContain("Her outfit, makeup and nails come from @image2");
    expect(t).toContain("MAKEUP STAYS: she wears exactly the makeup of @image2");
    // Nails typed in the direction become the one nails look of the set.
    const asked = variantPrompt({ ...base, extra: "black french tips on her nails" });
    expect(asked).toContain('describes her nails: write that nails look in "nails" instead');
    expect(variantPrompt(base)).not.toContain("describes her nails: write");
    const d = finishVariant("She sits.", vt, "", "black french tips on her nails", "", false, ["pose"], "", "", "black french tips, medium square nails");
    expect(d).toContain("NAILS: on every visible finger her nails are black french tips, medium square nails.");
    expect(d).not.toContain("NAILS STAY");
    expect(finishVariant("She sits.", vt, "", "", "", false, ["pose"])).not.toContain("NAILS STAY");
  });
  it("directs poses like a photographer, with natural hands that fit the place", () => {
    const p = variantPrompt(base);
    expect(p).toContain("POSE DIRECTION: direct every new pose the way a photographer directs a real model.");
    expect(p).toContain("where her weight sits");
    expect(p).toContain("never pressed or grabbed with flat palms");
    expect(p).toContain("only where it fits the place she is in");
  });
  it("moves her to a named place for real and keeps labels honest", () => {
    const p = variantPrompt({ ...base, spice: 4 });
    expect(p).toContain("She is now in <the place>, which replaces the photo's background entirely:");
    expect(p).toContain("When the user's creative direction names a place or setting");
    expect(p).toContain('a figure of speech that sounds like a place (such as "bedroom eyes") is only for an edit that moves her there too');
    expect(p).not.toContain("bedroom eyes straight");
    expect(editDims(["pose", "angle"], "pose, scene")).toEqual(["pose", "angle", "scene"]);
    expect(editDims(["pose"], "pose, angle")).toEqual(["pose"]);
    const moved = finishVariant("She is now in a bedroom.", vt, "", "in her bedroom", "", false, editDims(["pose"], "pose, scene"), "Light: sun from the right.");
    expect(moved).not.toContain("LIGHT FROM THE PHOTO");
    expect(moved).toContain("IMAGE LOOK: the same colour grade, grain and image quality as @image2");
    expect(moved).toContain("take the new pose, setting from the change");
  });
});
