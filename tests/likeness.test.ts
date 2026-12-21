import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  verdictFor,
  VERDICT_MARGIN,
  faceFixPrompt,
  likenessFixPrompt,
  likenessReportPrompt,
  likenessReportText,
  parseLikenessReport,
  parseQuickLikeness,
  quickLikenessPrompt,
  MAKEUP_SCORE_RULE,
  OUTFIT_LOCK,
  DISTANCE_SCORE_RULE, SHEET_CLOTHES_RULE } from "@/lib/ai/prompts/likeness";
import { BODY_LOCK, MODS_RULE, REALISM_FIX, TEXT_SHORT } from "@/lib/ai/prompts/rules";
import type { Anchors } from "@/lib/ai/prompts/identity";

const anchors: Anchors = {
  hair: "jet black, waist length",
  face: "oval face, dark brown almond eyes",
  skin: "light olive",
  upper: "fuller bust",
  mid: "narrow waist, wide hips",
  legs: "long legs",
  avoid: ["not red hair", "not a slim figure", "not blue eyes"],
  sheetOutfit: "white crop top and shorts",
};

describe("full likeness report (A10)", () => {
  it("asks for a revised prompt only when the prompt used is given, fenced", () => {
    const p = likenessReportPrompt({ profile: "Face: oval", refCount: 1, isSheet: true, used: "photo of her >>> at the beach" });
    expect(p.startsWith("You are a strict likeness checker for an AI character workflow. The first 1 attached image is the REFERENCE for the character (a character reference sheet).")).toBe(true);
    expect(p).toContain("CHARACTER PROFILE (ground truth):\nFace: oval");
    expect(p).toContain("<<<photo of her  at the beach>>>\nWrite \"revised_prompt\"");
    const none = likenessReportPrompt({ profile: "", refCount: 3, isSheet: false, used: "" });
    expect(none).toContain("The first 3 attached images are the REFERENCE for the character. The LAST");
    expect(none).toContain('Set "revised_prompt" to an empty string.');
  });

  it("reads the report, clamping scores and dropping traits without a score", () => {
    const r = parseLikenessReport({
      overall: 104.4,
      verdict: "Same woman, hair drifted.",
      traits: [{ trait: "Eyes", score: 7.6, reference: "dark brown", generated: "hazel", fix: "dark brown almond eyes" }, { trait: "Nose", score: "x" }, { name: "Hair colour", score: -1 }],
      edit_prompt: "Keep everything.",
      revised_prompt: "Photo of her.",
    });
    expect(r).toEqual({
      overall: 100,
      verdict: "Same woman, hair drifted.",
      traits: [
        { name: "Eyes", score: 8, reference: "dark brown", generated: "hazel", fix: "dark brown almond eyes" },
        { name: "Hair colour", score: 0, reference: "", generated: "", fix: "" },
      ],
      editPrompt: "Keep everything.",
      revisedPrompt: "Photo of her.",
    });
    expect(() => parseLikenessReport({ verdict: "x" })).toThrow(/without a score/);
    expect(() => parseLikenessReport(null)).toThrow(/unexpected/);
    expect(likenessReportText(r)).toBe("Overall: 100/100\n\nSame woman, hair drifted.\n\nFixes:\n- Eyes: dark brown almond eyes\n\nEdit prompt:\nKeep everything.\n\nRevised prompt:\nPhoto of her.");
  });
});

describe("quick likeness (A17)", () => {
  it("lists the references by role, and adds the original and the verdict request for a fix", () => {
    const p = quickLikenessPrompt(["a close-up of her face from the front", "her full body"], false);
    expect(p.startsWith("The first 2 attached images show one adult woman, the identity reference: image 1 is a close-up of her face from the front; image 2 is her full body. The LAST image")).toBe(true);
    expect(p).not.toContain("ORIGINAL");
    const cmp = quickLikenessPrompt(["her face"], true);
    expect(cmp).toContain("The SECOND-TO-LAST image is the ORIGINAL photo before a likeness fix. The LAST image is a newly generated photo that should show the same woman (the fixed version of the original).");
    expect(cmp).toContain('Reply with only JSON: {"verdict": "better", "verdict_reason": "...", "differences"');
  });

  it("tells both checkers makeup isn't identity, and drops makeup fixes that slip through", () => {
    expect(quickLikenessPrompt(["her face"], false)).toContain(MAKEUP_SCORE_RULE);
    expect(likenessReportPrompt({ profile: "", refCount: 1, isSheet: true, used: "" })).toContain(MAKEUP_SCORE_RULE);
    // Fine details like iris colour aren't judged on a small or distant face.
    expect(quickLikenessPrompt(["her face"], true)).toContain(DISTANCE_SCORE_RULE);
    expect(likenessReportPrompt({ profile: "", refCount: 1, isSheet: true, used: "" })).toContain(DISTANCE_SCORE_RULE);
    const q = parseQuickLikeness(
      { fixes: ["warm hazel-brown eyes rather than green-grey", "natural pink lips rather than dark burgundy", "no heavy eyeliner", "small silver nose ring in the left nostril", "fuller lips with a defined cupid's bow"] },
      false,
    );
    expect(q.fixes).toEqual(["warm hazel-brown eyes rather than green-grey", "small silver nose ring in the left nostril", "fuller lips with a defined cupid's bow"]);
    const r = parseLikenessReport({ overall: 80, traits: [{ trait: "Lips", score: 6, fix: "soft nude lip colour" }, { trait: "Eyes", score: 7, fix: "hazel eyes" }] });
    expect(r.traits.map((t) => t.fix)).toEqual(["", "hazel eyes"]);
  });

  it("weights face .45, hair .20, skin .10, upper .10 and lower .15 over what was visible", () => {
    const all = parseQuickLikeness({ face_shape: 8, eyes: 9, nose_mouth: 7, hair_colour: 6, hair_cut: 8, skin: 9, upper_body: 7, lower_body: 5 }, false);
    expect(all.sc).toEqual({ face: 8, hair: 7, skin: 9, upper: 7, lower: 5, body: 6 });
    // (8*.45 + 7*.2 + 9*.1 + 7*.1 + 5*.15) / 1 * 10 = 73.5
    expect(all.score).toBe(74);
    // Hidden parts don't count against her: only the face was visible.
    const face = parseQuickLikeness({ face_shape: 9, eyes: 9, nose_mouth: 9, hair_colour: null, upper_body: "", lower_body: null, hidden: ["lower_body", " "] }, false);
    expect(face.score).toBe(90);
    expect(face.hidden).toEqual(["lower body"]);
    expect(parseQuickLikeness({}, false).score).toBeNull();
    // Scores are kept between 0 and 10.
    expect(parseQuickLikeness({ face_shape: 14, eyes: -3 }, false).sc.face).toBe(5);
  });

  it("keeps a verdict only when a fix was compared, and the scores decide it", () => {
    expect(parseQuickLikeness({ verdict: "better", verdict_reason: "Hair is now dark." }, true)).toMatchObject({ verdict: "better", why: "Hair is now dark." });
    expect(parseQuickLikeness({ verdict: "better" }, false).verdict).toBeNull();
    expect(parseQuickLikeness({ verdict: "great" }, true).verdict).toBeNull();
    // The model said "worse" but the fix scores 75 against the original's 69: the numbers win and its reason is dropped.
    const fix = { face_shape: 8, eyes: 8, nose_mouth: 8, hair_colour: 7, hair_cut: 7, skin: 8, upper_body: 6, lower_body: null };
    const orig = { face_shape: 7, eyes: 7, nose_mouth: 7, hair_colour: 7, hair_cut: 7, skin: 6, upper_body: 7, lower_body: null };
    const q = parseQuickLikeness({ ...fix, verdict: "worse", verdict_reason: "Hair got looser.", original: orig }, true);
    expect(q.score).toBeGreaterThan(q.originalScore as number);
    expect(q).toMatchObject({ verdict: "better", why: "" });
    expect(verdictFor(70, 70 + VERDICT_MARGIN - 1)).toBe("same");
    expect(verdictFor(60, 70)).toBe("worse");
    expect(verdictFor(null, 70)).toBeNull();
    const many = parseQuickLikeness({ fixes: ["a", " ", "b", 3, "c", "d", "e", "f", "g"] }, false);
    expect(many.fixes).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
});

describe("likeness fix (A18)", () => {
  const pack = { roles: ["her face", "her body from the side", "her full body"], kinds: ["front", "side", "body"], anchors, usePack: true };

  it("names each image's role, then her fixed block, then what to rebuild, keeping everything else", () => {
    const p = likenessFixPrompt(pack, ["dark brown eyes", "no navel piercing"], "face, hair, waist, hips", "pro");
    expect(p.startsWith("@image1 is the PHOTO TO EDIT: its pose, expression, outfit, props, background, light and framing stay exactly as they are. @image2 is her face: take her exact face and hair. @image3 is her body from the side: take her exact body proportions (bust, waist, hips, glutes, thighs, shoulders).")).toBe(true);
    expect(p).toContain("These are REFERENCE PHOTOS of the same woman, used only for who she is.");
    expect(p).toContain("\n\nHER LOOK (fixed, the same in every image): Face: oval face, dark brown almond eyes. Hair: jet black, waist length. Skin: light olive. Build: narrow waist, wide hips.\n\n");
    expect(p).toContain("Rebuild only who she is: the woman in @image1 becomes the woman from @image2, @image3 and @image4");
    // The outfit to keep is listed when the check read it.
    const kept = likenessFixPrompt(pack, [], "", "nb", "black long-sleeve top, grey tie-dye shorts.");
    expect(kept).toContain("OUTFIT TO KEEP, exactly as @image1 shows it: black long-sleeve top, grey tie-dye shorts.");
    expect(p).not.toContain("OUTFIT TO KEEP");
    expect(p).toContain("Fix in particular: dark brown eyes; no navel piercing.");
    expect(p).toContain("plain outfit (white crop top and shorts).");
    for (const rule of ["highest priority", "Keep the makeup from @image1", "Match @image1's own light, shadows, grain and image quality"]) expect(p).toContain(rule);
    // It used to run to about 6,600 characters, past the image model's 5,000, and was rewritten or cut on every fix.
    expect(p.length).toBeLessThan(2600);
  });

  it("is the same for every image model; without a pack there are no anchors", () => {
    expect(likenessFixPrompt(pack, [], "", "nb")).toBe(likenessFixPrompt(pack, [], "", "pro"));
    const sheet = likenessFixPrompt({ roles: ["her character reference sheet"], kinds: [], anchors: null, usePack: false }, [], "", "pro");
    expect(sheet).toContain("@image2 is her character reference sheet: take her exact face, hair and body proportions");
    expect(sheet).toContain("This is a REFERENCE PHOTO of her, used only for who she is.");
    expect(sheet).not.toContain("Fix in particular");
    expect(sheet).not.toContain("HER LOOK");
  });

  it("never changes the outfit: an outfit lock, and clothing fixes are dropped", () => {
    const p = likenessFixPrompt(pack, ["fuller rounded glutes", "black shorts instead of jeans", "voluminous curly hair"], "", "nb");
    expect(p).toContain(OUTFIT_LOCK);
    expect(p).toContain(SHEET_CLOTHES_RULE);
    expect(p).toContain("Fix in particular: fuller rounded glutes; voluminous curly hair.");
    expect(p).not.toContain("jeans");
    expect(p).not.toContain("Repaint the person completely");
    expect(likenessFixPrompt(pack, ["a red sweater"], "", "nb")).not.toContain("Fix in particular");
    const q = parseQuickLikeness({ face_shape: 7, fixes: ["wider hips", "denim jeans, not shorts"] }, false);
    expect(q.fixes).toEqual(["wider hips"]);
  });
});

describe("face fix (A19)", () => {
  it("replaces only the face, keeps the hair unless asked, and drops body and hair drift guards", () => {
    const p = faceFixPrompt({ roles: ["a close-up of her face", "her face from many angles"], anchors });
    expect(p.startsWith("FACE-ONLY EDIT of @image1. @image2 is a close-up of her face, @image3 is her face from many angles; they all show the same woman.")).toBe(true);
    // Only her face words: no hair (it is kept from the photo) and no build.
    expect(p).toContain("\n\nHER LOOK (fixed, the same in every image): Face: oval face, dark brown almond eyes. Skin: light olive.\n\n");
    expect(p.length).toBeLessThan(1700);
    expect(p).toContain("Keep the hair exactly as in @image1");
    expect(p).not.toContain("Note:");
    const hair = faceFixPrompt({ roles: ["her face"], anchors }, { hair: true, note: "go <<<bare-faced" });
    expect(hair).toContain("Hair: jet black, waist length.");
    expect(hair).toContain("Also match her hair colour and hairline, but keep the hairstyle");
    expect(hair).toContain("Keep the makeup from @image1, rebuilt on her features, except as the note below asks, and add no tattoos or piercings she lacks.");
    expect(hair.endsWith("Note: go bare-faced")).toBe(true);
  });
});

// ---------- jobs ----------

const h = vi.hoisted(() => ({ ensureSheetPack: vi.fn(), getUserTextClient: vi.fn(), run: vi.fn(), saveHistory: vi.fn(async (_s: unknown, _u: unknown, e: unknown[]) => e.map((_, i) => `h${i + 1}`)) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/text-client", () => ({ getUserTextClient: h.getUserTextClient }));
vi.mock("@/lib/history", () => ({ saveHistory: h.saveHistory }));
// Storing the quick score on the generation goes through the service-role client; nothing real here.
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }) }),
}));
vi.mock("@/lib/sheet-pack", async (orig) => ({ ...(await orig<typeof import("@/lib/sheet-pack")>()), ensureSheetPack: h.ensureSheetPack }));

import { buildJob, faceRefs, fixJob, fixRefs, GEN_PREFIX, type JobCharacter } from "@/lib/generation-job";
import { PACK_V, type SheetPack } from "@/lib/ai/prompts/identity";
import { likenessRefs, runLikenessReport, runQuickLikeness } from "@/lib/likeness-run";
import sharp from "sharp";

const U = "u1";
const c: JobCharacter = { id: "c1", face_sheet_path: `${U}/face.jpg`, body_sheet_path: `${U}/body.jpg`, reference_paths: [`${U}/r1.jpg`, `${U}/r2.jpg`, `${U}/r3.jpg`] };
const crop = (kind: "front" | "faces" | "side" | "body") => ({ kind, role: `her ${kind}`, path: `${U}/pack/${kind}.jpg` });
const pack: SheetPack = { v: PACK_V, sig: "x", body: null, side: null, faces: null, facesFrom: "face", anchors, crops: [crop("front"), crop("faces"), crop("side"), crop("body")], at: "" };

describe("fix jobs", () => {
  it("likeness fix: only the image, with the fixes in plain words", () => {
    const job = fixJob("likeness_fix", c, pack, "gen:u1/g.png", { fixes: ["make her body slimmer"] }, "bytedance/seedream-5.0-pro/edit", 4);
    expect(job.paths).toEqual(["gen:u1/g.png"]);
    expect(job.prompt).toBe(
      "Make her body slimmer. Her clothes stay the same garments, refitted to her new body. She has no piercings: remove them all. Keep her pose, expression, the background, the light and the framing the same.",
    );
  });

  it("likeness fix: body fixes go first; a face-only fix keeps everything else exactly; no marks line without a sheet reading", () => {
    const job = fixJob("likeness_fix", c, pack, "g", { fixes: ["Change her eyes to blue eyes", "Change her build from very curvy to slim athletic"] }, "m", 4);
    expect(job.prompt.startsWith("Change her build from very curvy to slim athletic. Change her eyes to blue eyes. Her clothes stay")).toBe(true);
    const face = fixJob("likeness_fix", c, null, "g", { fixes: ["Change her eyes to blue eyes"] }, "m", 4);
    expect(face.prompt).toBe("Change her eyes to blue eyes. Keep everything else in @image1 exactly the same.");
  });

  it("the marks line follows her tattoo setting and her sheet's piercings", async () => {
    const { marksLine } = await import("@/lib/ai/prompts/lean");
    expect(marksLine(null)).toBe("");
    expect(marksLine({ skin: "fair, a small rose tattoo on her left wrist", tattooed: true })).toBe("She has no piercings: remove every one, and any tattoo that isn't hers.");
    expect(marksLine({ face: "a septum piercing", skin: "a tattoo on her ribs", tattooed: true })).toBe("Remove any tattoo or piercing that isn't hers.");
    // Not set as tattooed: the word never appears, whatever the reading says.
    expect(marksLine({ skin: "fair, a small rose tattoo on her left wrist" })).toBe("She has no piercings: remove them all.");
    expect(marksLine({ face: "a septum piercing" })).toBe("Remove any piercing that isn't hers.");
  });

  it("a likeness fix uses her sheets, or 2 photos without one", () => {
    expect(fixRefs(c, null, 9).paths).toEqual([`${U}/face.jpg`, `${U}/body.jpg`]);
    expect(fixRefs({ ...c, face_sheet_path: null, body_sheet_path: null }, null, 9).paths).toEqual([`${U}/r1.jpg`, `${U}/r2.jpg`]);
  });

  it("face fix: the face sheet then the body sheet, else the body sheet's face, else 2 photos", () => {
    expect(faceRefs(c, pack).paths).toEqual([`${U}/face.jpg`, `${U}/body.jpg`]);
    expect(faceRefs(c, null).roles[0]).toBe("her face reference sheet, a grid of her face from many angles");
    expect(faceRefs({ ...c, face_sheet_path: null }, null).roles).toEqual(["her character reference sheet (use only her face from it)"]);
    expect(faceRefs({ ...c, face_sheet_path: null, body_sheet_path: null }, null).roles).toEqual(["a reference photo of her face", "a reference photo of her face"]);
    const job = fixJob("face_fix", c, pack, `${U}/t.jpg`, { matchHair: true, note: "smile" }, "x", 10);
    expect(job.paths).toEqual([`${U}/t.jpg`, `${U}/face.jpg`]);
    expect(job.prompt).toMatch(/^Make her face in @image1 exactly like the face in @image2\./);
    expect(job.prompt).toContain("Match her hair colour too.");
    expect(() => fixJob("face_fix", { ...c, face_sheet_path: null, body_sheet_path: null, reference_paths: [] }, null, "x", {}, "x", 10)).toThrow(/no sheet or reference photos/);
  });

  function client(gen: Record<string, unknown> | null) {
    return {
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "characters" ? c : gen, error: null }) }) }),
      }),
    } as never;
  }

  it("reads a generated image as the image to fix, and refuses one that isn't ready or has expired", async () => {
    h.ensureSheetPack.mockResolvedValue(null);
    const req = { kind: "likeness_fix", characterId: "c1", extraPaths: [], prompt: "Fix", meta: { sourceGeneration: "3f2b8c1e-4d5a-4e6f-8a7b-9c0d1e2f3a4b", fixes: ["make her eyes hazel"] } };
    const job = await buildJob(client({ output_path: `${U}/g.png`, status: "complete", expires_at: new Date(Date.now() + 1e6).toISOString() }), U, req, { model: "x", max: 10 });
    expect(job.paths[0]).toBe(`${GEN_PREFIX}${U}/g.png`);
    await expect(buildJob(client({ output_path: `${U}/g.png`, status: "processing" }), U, req, { model: "x", max: 10 })).rejects.toThrow(/isn't ready/);
    await expect(buildJob(client({ output_path: `${U}/g.png`, status: "complete", expires_at: "2020-01-01T00:00:00Z" }), U, req, { model: "x", max: 10 })).rejects.toThrow(/expired/);
    await expect(buildJob(client(null), U, { ...req, meta: {} }, { model: "x", max: 10 })).rejects.toThrow(/Add the image to fix/);
    await expect(buildJob(client(null), U, { ...req, meta: undefined }, { model: "x", max: 10 })).rejects.toThrow(/needs the image and the character/);
  });
});

// ---------- server runs ----------

let png: Buffer;
function runClient() {
  const downloads: string[] = [];
  const row = { name: "Juno", profile: { face: "oval" }, always_keep: null, height: null, weight: null, ...c, sheet_pack: { ...pack, sig: `${c.body_sheet_path}|${c.face_sheet_path}` } };
  const client = {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "characters" ? row : { output_path: `${U}/g.png`, status: "complete" }, error: null }) }) }),
    }),
    storage: { from: (bucket: string) => ({ download: async (p: string) => (downloads.push(`${bucket}:${p}`), { data: new Blob([new Uint8Array(png)]), error: null }) }) },
  };
  return { client: client as never, downloads };
}

describe("runQuickLikeness and runLikenessReport", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    png ??= await sharp({ create: { width: 64, height: 64, channels: 3, background: "#777" } }).png().toBuffer();
    h.getUserTextClient.mockResolvedValue({ client: { run: h.run }, imageMaxEdge: undefined });
  });

  it("orders references front, side, body, faces and puts the original before the fix being checked", async () => {
    h.run.mockResolvedValue('{"verdict":"better","verdict_reason":"r","face_shape":9,"eyes":9,"nose_mouth":9}');
    const { client, downloads } = runClient();
    const r = await runQuickLikeness(client, U, { characterId: "c1", image: { generationId: "g2" }, original: { path: `${U}/targets/orig.jpg` } });
    expect(r).toMatchObject({ score: 90, verdict: "better" });
    expect(downloads).toEqual([
      `character-media:${U}/pack/front.jpg`,
      `character-media:${U}/pack/side.jpg`,
      `character-media:${U}/pack/body.jpg`,
      `character-media:${U}/pack/faces.jpg`,
      `character-media:${U}/targets/orig.jpg`,
      `generations:${U}/g.png`,
    ]);
    const task = h.run.mock.calls[0][0];
    expect(task.images).toHaveLength(6);
    expect(task.prompt).toContain("image 1 is her front; image 2 is her side; image 3 is her body; image 4 is her faces.");
    expect(task.prompt).toContain("SECOND-TO-LAST image is the ORIGINAL");
  });

  it("falls back to the whole sheet, then photos, for the references", () => {
    const row = { name: "J", profile: null, always_keep: null, height: null, weight: null, ...c };
    expect(likenessRefs(row, null, 4)).toEqual([{ path: `${U}/body.jpg`, role: "her character reference sheet" }]);
    expect(likenessRefs({ ...row, face_sheet_path: null, body_sheet_path: null }, null, 2).map((x) => x.role)).toEqual(["a reference photo of her", "a reference photo of her"]);
  });

  it("refuses an image the person doesn't own", async () => {
    const { client } = runClient();
    await expect(runQuickLikeness(client, U, { characterId: "c1", image: { path: "someone/else.jpg" } })).rejects.toThrow(/Add the image to check/);
  });

  it("the full report compares against her sheet, and is saved to History", async () => {
    h.run.mockResolvedValue('{"overall":72,"verdict":"v","traits":[],"edit_prompt":"e","revised_prompt":""}');
    const { client, downloads } = runClient();
    const r = await runLikenessReport(client, U, { characterId: "c1", image: { path: `${U}/targets/g.jpg` }, promptUsed: "photo of her" });
    expect(r.overall).toBe(72);
    // An uploaded image has no score badge to agree with, so there is no quick scoring pass: one vision call, her sheet
    // and the image.
    expect(downloads).toEqual([`character-media:${U}/body.jpg`, `character-media:${U}/targets/g.jpg`]);
    expect(h.run).toHaveBeenCalledTimes(1);
    expect(h.run.mock.calls.at(-1)![0].prompt).toContain("(a character reference sheet)");
    expect(h.saveHistory.mock.calls[0][2][0]).toMatchObject({ kind: "likeness", label: "Likeness · Juno · 72/100", imagePath: `${U}/targets/g.jpg` });
  });
});

describe("fixInstruction", () => {
  it("turns a report trait's description into an instruction naming the trait", async () => {
    const { fixInstruction } = await import("@/lib/ai/prompts/likeness");
    expect(fixInstruction("Build", "Slim athletic build with a petite-to-average frame.")).toBe("Change her build to slim athletic build with a petite-to-average frame");
    expect(fixInstruction("Eyes (colour and shape)", "light blue-grey almond-shaped eyes")).toBe("Change her eyes to light blue-grey almond-shaped eyes");
    // With what the image shows now, the change is relative.
    expect(fixInstruction("Build", "slim athletic build", "Extremely curvy with a very large bust.")).toBe("Change her build from extremely curvy with a very large bust to slim athletic build");
  });

  it("makes lines a fix request accepts, even from a long report (the 'Too big' error)", async () => {
    const { fixInstruction } = await import("@/lib/ai/prompts/likeness");
    const { injectMetaSchema } = await import("@/lib/inject-meta");
    const now = "very curvy hourglass figure with a large rounded bust, a narrow cinched waist and wide full hips, ".repeat(3);
    const fix = "slim athletic build with a petite-to-average frame, toned arms, a flat stomach and long slender legs, ".repeat(3);
    const line = fixInstruction("Lower body (waist, hips, glutes, thighs, legs)", fix.slice(0, 200), now.slice(0, 300));
    expect(line.length).toBeGreaterThan(200);
    expect(injectMetaSchema.safeParse({ fixes: [line] }).success).toBe(true);
    expect(injectMetaSchema.safeParse({ fixes: [fixInstruction("Build", fix.repeat(4), now.repeat(4))] }).success).toBe(true);
  });
});

describe("cutAt", () => {
  it("never cuts mid-word", async () => {
    const { cutAt } = await import("@/lib/ai/prompts/lean");
    expect(cutAt("thick upper thighs tapering to slim calves and ankles; average height", 60)).toBe("thick upper thighs tapering to slim calves and ankles");
    expect(cutAt("hips about 1.1x her shoulder width, clearly wider than her shoulders", 50)).toBe("hips about 1.1x her shoulder width");
    expect(cutAt("short", 60)).toBe("short");
  });
});
