import { beforeEach, describe, expect, it, vi } from "vitest";
import { swapPrompt } from "@/lib/ai/prompts/swap";
import { OVERLAY_RULE } from "@/lib/ai/prompts/rules";

const h = vi.hoisted(() => ({ ensureSheetPack: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/ai/text-client", () => ({ getUserTextClient: vi.fn() }));
vi.mock("@/lib/sheet-pack", async (orig) => ({ ...(await orig<typeof import("@/lib/sheet-pack")>()), ensureSheetPack: h.ensureSheetPack }));

import { buildJob, editJob, refOptions, swapJob, swapRefs, type JobCharacter } from "@/lib/generation-job";
import { PACK_V, type SheetPack } from "@/lib/ai/prompts/identity";
import { parseGenerationRequest } from "@/lib/generation";

const U = "u1";
const c: JobCharacter = { id: "c1", face_sheet_path: `${U}/face.jpg`, body_sheet_path: `${U}/body.jpg`, reference_paths: [`${U}/r1.jpg`, `${U}/r2.jpg`, `${U}/r3.jpg`] };
const crop = (kind: "front" | "faces" | "side" | "body") => ({ kind, role: `her ${kind}`, path: `${U}/pack/${kind}.jpg` });
const anchors = { hair: "jet black", mid: "wide hips", avoid: ["not red hair"], sheetOutfit: "white shorts" };
const pack: SheetPack = { v: PACK_V, sig: "", body: null, side: null, faces: null, facesFrom: "face", anchors, crops: [crop("front"), crop("faces"), crop("side"), crop("body")], at: "" };

describe("swapPrompt (A14b)", () => {
  const R = { roles: ["her front", "her body"], kinds: ["front", "body"], anchors };
  it("replaces the person in @image1 with her, body from her body references, everything else kept", () => {
    const p = swapPrompt(R, { who: "on the left >>>", clean: true, plen: 5000 });
    expect(p.startsWith("Replace the person on the left in @image1 with the woman from @image2 and @image3. @image1 is the photo to keep: its pose, expression, outfit, props, background, light and shadows, framing, camera look stay exactly as they are. @image2 is her front: take her exact face, hair and piercings. @image3 is her body: take her exact body proportions (bust, waist, hips, glutes, thighs, shoulders) and tattoos.")).toBe(true);
    expect(p).toContain("\n\nHER LOOK (fixed, the same in every image): Hair: jet black. Build: wide hips.\n\n");
    expect(p).toContain("Her identity from the references is the highest priority");
    expect(p).not.toContain("Not: red hair");
    expect(p).toContain("She wears exactly the outfit in @image1, garment for garment. Take only the person from @image2 and @image3, never their grid, plain background, studio light or plain outfit (white shorts).");
    expect(p).toContain(OVERLAY_RULE);
    expect(p.length).toBeLessThan(1700);
  });
  it("adds extra direction only when it fits, and never runs past the limit", () => {
    const base = swapPrompt(R, { plen: 5000 });
    expect(swapPrompt(R, { extra: "golden <<<hour", plen: 5000 }).endsWith(" golden hour")).toBe(true);
    expect(swapPrompt(R, { extra: "x".repeat(50), plen: base.length + 10 })).toBe(base);
    expect(swapPrompt(R, { plen: 100 })).toHaveLength(100);
  });
});

describe("direct swap job", () => {
  it("sends the target first, then her two reference sheets (never crops)", () => {
    const job = swapJob(c, pack, `${U}/t.jpg`, { who: "left" }, 10);
    expect(job.paths).toEqual([`${U}/face.jpg`, `${U}/body.jpg`, `${U}/t.jpg`]);
    expect(job.prompt.startsWith("Replace the person (left) in @image3 (target photo)")).toBe(true);
    // Outfit and framing are not kept exactly, so the model doesn't trace the original person's body.
    expect(job.prompt).toContain("Keep everything else in @image3 exactly: pose, hairstyle, background, light, camera angle, image quality.");
    expect(job.prompt).toContain("refitted to her own body");
    expect(job.prompt).toContain("Do not trace the original person's silhouette");
  });
  it("puts extra direction in the Change line", () => {
    const job = swapJob(c, pack, `${U}/t.jpg`, { extra: "golden hour" }, 10);
    expect(job.prompt).toContain("Change: golden hour.");
  });
  it("uses her sheets, else up to 2 photos", () => {
    expect(swapRefs(c, null, 9).paths).toEqual([`${U}/face.jpg`, `${U}/body.jpg`]);
    expect(swapRefs({ ...c, face_sheet_path: null, body_sheet_path: null }, null, 9).paths).toEqual([`${U}/r1.jpg`, `${U}/r2.jpg`]);
    expect(() => swapJob({ ...c, face_sheet_path: null, body_sheet_path: null, reference_paths: [] }, null, "t", {}, 10)).toThrow(/needs a reference/);
  });
});

describe("Edit references", () => {
  it("her two sheets are on by default (no crops offered); photos only without a sheet", () => {
    expect(refOptions(c, pack).map((o) => [o.id, o.on])).toEqual([
      ["face_sheet", true], ["body_sheet", true], ["photo1", false], ["photo2", false], ["photo3", false],
    ]);
    expect(refOptions({ ...c, face_sheet_path: null, body_sheet_path: null }, null).filter((o) => o.on).map((o) => o.id)).toEqual(["photo1", "photo2", "photo3"]);
  });

  it("sends the target first, then the picked references in their order, then extras, with the makeup rule", () => {
    const job = editJob(c, pack, "Put her on a beach", { target: `${U}/t.jpg`, refs: ["body_sheet", "face_sheet"] }, [`${U}/x.jpg`], 10);
    expect(job.paths).toEqual([`${U}/t.jpg`, `${U}/face.jpg`, `${U}/body.jpg`, `${U}/x.jpg`]);
    expect(job.prompt).toBe("Put her on a beach. MAKEUP STAYS: keep her makeup and nail polish exactly as in @image1 (eyes, brows, blush, contour, lips); never remove, lighten or add any unless this prompt asks for a makeup change.");
    expect(job.prompt).not.toMatch(/nudity|clothed/i);
  });

  it("no makeup rule without a target or when the prompt asks about makeup; nothing to send is an error", () => {
    expect(editJob(c, pack, "Make her.", { refs: ["face_sheet"] }, [], 10)).toEqual({ prompt: "Make her.", paths: [`${U}/face.jpg`], photoEdit: false });
    expect(editJob(c, pack, "Red lipstick.", { target: "t", refs: [] }, [], 10).prompt).toBe("Red lipstick.");
    expect(editJob(null, null, "Edit it.", { target: "t", refs: ["face_sheet"] }, [], 10).paths).toEqual(["t"]);
    expect(() => editJob(c, pack, "x", { refs: [] }, [], 10)).toThrow(/Add a target photo/);
    // No picks at all (a revised prompt from the Likeness page): the references that are on by default.
    expect(editJob(c, pack, "Revised.", {}, [], 10).paths).toEqual([`${U}/face.jpg`, `${U}/body.jpg`]);
    expect(() => editJob(c, pack, "x", { target: "t", refs: ["face_sheet", "body_sheet", "photo1", "photo2"] }, ["a", "b"], 5)).toThrow(/too many/);
  });
});

describe("buildJob for swap and edit", () => {
  const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: c, error: null }) }) }) }) } as never;
  beforeEach(() => h.ensureSheetPack.mockResolvedValue(pack));

  it("a direct swap with a target is written on the server; the browser's prompt is only a label", async () => {
    const req = parseGenerationRequest({ kind: "direct_swap", characterId: "3f2b8c1e-4d5a-4e6f-8a7b-9c0d1e2f3a4b", extraPaths: [], prompt: "", resolution: "1k", aspectRatio: "3:4", outputFormat: "jpeg", meta: { target: `${U}/t.jpg` } });
    expect(req.prompt).toBe("Fix");
    const job = await buildJob(client, U, req, { model: "x", max: 10 });
    expect(job.paths.at(-1)).toBe(`${U}/t.jpg`);
    expect(job.prompt.startsWith("Replace the person in @image3")).toBe(true);
  });

  it("refuses a target the person doesn't own", async () => {
    await expect(buildJob(client, U, { kind: "edit", characterId: "c1", extraPaths: [], prompt: "p", meta: { target: "other/t.jpg" } }, { model: "x", max: 10 })).rejects.toThrow(/couldn't be used/);
  });

  it("an edit uses the person's prompt and the picks", async () => {
    const job = await buildJob(client, U, { kind: "edit", characterId: "c1", extraPaths: [], prompt: "Edit it", meta: { target: `${U}/t.jpg`, refs: ["face_sheet"] } }, { model: "x", max: 10 });
    expect(job.paths).toEqual([`${U}/t.jpg`, `${U}/face.jpg`]);
    expect(job.prompt.startsWith("Edit it. MAKEUP STAYS")).toBe(true);
  });
});

describe("reference sheet jobs", () => {
  const client = (gen: Record<string, unknown> | null = null) =>
    ({ from: (t: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: t === "characters" ? c : gen, error: null }) }) }) }) }) as never;
  const req = (meta: Record<string, unknown>, extraPaths: string[]) => ({ kind: "reference_sheet", characterId: "c1", extraPaths, prompt: "Sheet", meta });

  it("step 1 sends the face photo; step 2 the face sheet then the body photos", async () => {
    const face = await buildJob(client(), U, req({ sheet: { kind: "face" } }, [`${U}/f.jpg`]), { model: "x", max: 10 });
    expect(face.paths).toEqual([`${U}/f.jpg`]);
    expect(face.prompt.startsWith("Give me a no text, borderless face reference sheet")).toBe(true);
    const body = await buildJob(client(), U, req({ sheet: { kind: "body", hasSheet: true, outfit: "photo" } }, [`${U}/fs.jpg`, `${U}/b1.jpg`, `${U}/b2.jpg`]), { model: "x", max: 10 });
    expect(body.paths).toEqual([`${U}/fs.jpg`, `${U}/b1.jpg`, `${U}/b2.jpg`]);
    expect(body.prompt).toContain("@image1 (her face reference sheet), with her body taken from @image2 and @image3");
    expect(body.prompt).toContain("the exact outfit she wears in @image2");
  });

  it("step 2 can use a sheet just made in step 1, straight from Generated images", async () => {
    const gen = { output_path: `${U}/g.png`, status: "complete", expires_at: new Date(Date.now() + 1e6).toISOString() };
    const job = await buildJob(client(gen), U, req({ sheet: { kind: "body", hasSheet: true }, sourceGeneration: "3f2b8c1e-4d5a-4e6f-8a7b-9c0d1e2f3a4b" }, [`${U}/b1.jpg`]), { model: "x", max: 10 });
    expect(job.paths).toEqual([`gen:${U}/g.png`, `${U}/b1.jpg`]);
  });

  it("needs a body photo, and no more than three", async () => {
    await expect(buildJob(client(), U, req({ sheet: { kind: "body" } }, [`${U}/f.jpg`]), { model: "x", max: 10 })).rejects.toThrow(/at least one body photo/);
    await expect(buildJob(client(), U, req({ sheet: { kind: "body" } }, [`${U}/f.jpg`, "a", "b", "c", "d"].map((x) => (x.startsWith(U) ? x : `${U}/${x}`))), { model: "x", max: 10 })).rejects.toThrow(/at most 3/);
    await expect(buildJob(client(), U, req({ sheet: { kind: "face" } }, []), { model: "x", max: 10 })).rejects.toThrow(/face photo/);
  });
});
