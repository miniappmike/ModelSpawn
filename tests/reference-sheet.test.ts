import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const h = vi.hoisted(() => ({ enforceRateLimit: vi.fn(async () => {}), setTattooed: vi.fn(async (..._a: unknown[]) => true) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ratelimit", () => ({ enforceRateLimit: h.enforceRateLimit }));
vi.mock("@/lib/generation", () => ({ GENERATIONS_BUCKET: "generations" }));
vi.mock("@/lib/sheet-pack", () => ({ setTattooed: h.setTattooed }));

import { sheetPrompts } from "@/lib/ai/prompts/sheets";
import { injectMetaSchema } from "@/lib/inject-meta";
import { SHEET_ASPECT_RATIO } from "@/lib/sheet-options";
import { IMAGE_ASPECT_RATIOS } from "@/lib/ai/providers/types";
import { UserFacingError } from "@/lib/errors";
import { attachGeneratedSheet } from "@/lib/reference-sheet";

describe("reference sheet prompts (A13b)", () => {
  it("the face sheet is a short, plain prompt: two rows of three, no text, no accessories", () => {
    const p = sheetPrompts(false, false).face;
    expect(p).toBe(
      "Give me a no text, borderless face reference sheet of the woman in @image1 on a plain, clean white background, with no boxes, frames or borders around the portraits. One row she makes a straight, neutral face looking forward, then at 45 degrees, then in side profile. Next row she is smiling with realistic, non-perfect human teeth, forward, then at 45 degrees, then in side profile. She is bare shoulders and up, with her whole hair fully in frame and uncropped in every portrait, including the top of her head and the full length of her hair, and no accessories and no earrings.",
    );
    expect(sheetPrompts(true, 3).face).toBe(p);
  });

  it.each([1, 2, 3])("labels %i body photos once and only asks for plain skin when requested, without the word tattoo", (n) => {
    const tags = ["@image2", "@image3", "@image4"].slice(0, n).join(" ");
    const intro = `This is the face @image1. This is the body ${tags}. In every view her bust, waist, hips, glutes and thighs are the same size, fullness and width as in ${tags}, with the same ab definition and muscle tone.`;
    const plain = sheetPrompts(true, n, { tattoos: true }).body;
    expect(plain.startsWith(intro)).toBe(true);
    expect(plain.match(/@image/g)).toHaveLength(2 * n + 1);
    expect(plain).toContain("Four uncropped full-body views side by side in one row");
    expect(plain).toContain("front view, three-quarter view turned to her left, left side profile, and back view");
    expect(plain).toContain("same floor line, head to feet fully visible");
    // Her arms spread and a hand was cut off at the edge of the front view (owner's sheet, Jan 2).
    expect(plain).toContain("arms hanging down at her sides with a little space between arms and waist, both hands fully inside each view");
    // "Friendly" made her half-smile (owner, Jan 2).
    expect(plain).toContain("Her face is calm and neutral in all four, with relaxed, closed lips.");
    expect(plain).not.toMatch(/friendly|smil/i);
    expect(plain).not.toMatch(/tattoo|shrink|exaggerated|wrapped tightly|fashion-catalogue/i);
    expect(sheetPrompts(false, n).body).toBe(plain);
    expect(sheetPrompts(true, n, { tattoos: false }).body).toBe(plain.replace(intro, intro + " Her skin is plain and natural in every view."));
  });

  it("ignores retired proportion settings on older sheet requests", () => {
    const sheet = { kind: "body", tattoos: false, gluteSize: "larger", gluteShape: "heart", cup: "D" };
    expect(injectMetaSchema.parse({ sheet }).sheet).toEqual({ kind: "body", tattoos: false });
    expect(sheetPrompts(true, 2, sheet)).toEqual(sheetPrompts(true, 2, { tattoos: false }));
  });

  it("is always the black bikini, even for requests with the retired outfit choice", () => {
    const old = { kind: "body", outfit: "covered", outfitText: "a red dress", tattoos: false };
    expect(injectMetaSchema.parse({ sheet: old }).sheet).toEqual({ kind: "body", tattoos: false });
    expect(sheetPrompts(true, 2).body).toContain("She is an adult woman. Outfit in all four views: a plain black microbikini with thin string ties, and bare feet.");
    expect(sheetPrompts(true, 2, old).body).toBe(sheetPrompts(true, 2, { tattoos: false }).body);
  });

  it("the bikini sheet has no fit or size words that could shrink her body", () => {
    for (const n of [1, 2, 3]) expect(sheetPrompts(true, n, { tattoos: false }).body).not.toMatch(/fitted|tight|hip-width|slim|small|petite|toned|athletic|average/i);
  });

  it("blends multiple photos only when requested", () => {
    expect(sheetPrompts(true, 3, { blend: true }).body).toContain("Blend these bodies into one @image2 @image3 @image4. In every view her bust, hips, glutes and thighs are as full and as wide as the fullest of @image2 @image3 @image4.");
    // One photo has nothing to blend.
    expect(sheetPrompts(true, 1, { blend: true }).body).toBe(sheetPrompts(true, 1).body);
  });

  it("turns each fine-tune stop into words, and takes that part out of the same-size line", () => {
    const plain = sheetPrompts(true, 1).body;
    expect(sheetPrompts(true, 1, { tune: {} }).body).toBe(plain);
    expect(sheetPrompts(true, 1, { tune: { bust: 0, shape: "photo" } }).body).toBe(plain);
    const body = sheetPrompts(true, 1, { tune: { bust: 2, waist: -1, butt: 3, shape: "heart" } }).body;
    expect(body).toContain(
      "In every view her hips and thighs are the same size, fullness and width as in @image2, with the same ab definition and muscle tone. Her bust is noticeably fuller than in @image2. Her waist is slightly slimmer than in @image2. Her butt is much fuller than in @image2. Her butt is heart-shaped, fuller at the lower curve.",
    );
    expect(sheetPrompts(true, 1, { tune: { bust: -3, waist: 2 } }).body).toContain("Her bust is much smaller than in @image2. Her waist is noticeably wider than in @image2.");
    expect(sheetPrompts(true, 2, { blend: true, tune: { bust: 1 } }).body).toContain("her hips, glutes and thighs are as full and as wide as the fullest of @image2 @image3. Her bust is slightly fuller than in @image2 @image3.");
  });

  it("only accepts real fine-tune stops", () => {
    const tune = { bust: 2, shape: "lifted" };
    expect(injectMetaSchema.parse({ sheet: { kind: "body", tune } }).sheet).toEqual({ kind: "body", tune });
    for (const bad of [{ bust: 4 }, { waist: 0.5 }, { shape: "anything" }]) expect(injectMetaSchema.safeParse({ sheet: { kind: "body", tune: bad } }).success).toBe(false);
  });

  it("makes each sheet in a shape the image model accepts", () => {
    expect(SHEET_ASPECT_RATIO).toEqual({ face: "3:2", body: "16:9" });
    for (const shape of Object.values(SHEET_ASPECT_RATIO)) expect(IMAGE_ASPECT_RATIOS).toContain(shape);
  });
});

const U = "3f2b8c1e-4d5a-4e6f-8a7b-9c0d1e2f3a4b";
const C = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const G = "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b";
const user = { id: U, email_confirmed_at: "2026-01-01T00:00:00Z" };
const future = () => new Date(Date.now() + 40 * 3600_000).toISOString();

type Opts = {
  gen?: Record<string, unknown> | null;
  character?: Record<string, unknown> | null;
  downloadFails?: boolean;
  uploadFails?: boolean;
  updateError?: boolean;
  updateMatchesNothing?: boolean;
};

// The user's client. Storage keeps a log of what was uploaded and removed; the database logs the updates.
async function setup(opts: Opts = {}) {
  const png = await sharp({ create: { width: 120, height: 80, channels: 4, background: { r: 200, g: 120, b: 90, alpha: 0.5 } } }).png().toBuffer();
  const log = { uploads: [] as { bucket: string; path: string; bytes: Buffer; type?: string }[], removed: [] as { bucket: string; paths: string[] }[], updates: [] as Record<string, unknown>[], downloads: [] as string[] };
  const gen = opts.gen === undefined ? { id: G, kind: "reference_sheet", status: "complete", output_path: `${U}/${G}.png`, expires_at: future(), character_id: C } : opts.gen;
  const character = opts.character === undefined ? { id: C, face_sheet_path: `${U}/characters/${C}/old-face.jpg`, body_sheet_path: `${U}/characters/${C}/old-body.jpg` } : opts.character;
  const supabase = {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "generations" ? gen : character }) }) }),
      update: (patch: Record<string, unknown>) => ({
        eq: () => ({
          select: async () => {
            log.updates.push(patch);
            return opts.updateError ? { data: null, error: new Error("db") } : { data: opts.updateMatchesNothing ? [] : [{ id: C }], error: null };
          },
        }),
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          log.downloads.push(`${bucket}/${path}`);
          return opts.downloadFails ? { data: null, error: new Error("gone") } : { data: new Blob([new Uint8Array(png)]), error: null };
        },
        upload: async (path: string, bytes: Buffer, o?: { contentType?: string }) => {
          log.uploads.push({ bucket, path, bytes, type: o?.contentType });
          return { error: opts.uploadFails ? new Error("full") : null };
        },
        remove: async (paths: string[]) => (log.removed.push({ bucket, paths }), { error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://signed.test/${bucket}/${path}` }, error: null }),
      }),
    },
  };
  return { supabase: supabase as never, log };
}

const save = (supabase: never, over: Record<string, unknown> = {}) => attachGeneratedSheet(supabase, user, { generationId: G, characterId: C, slot: "face_sheet", ...over } as never);

beforeEach(() => (h.enforceRateLimit.mockClear(), h.setTattooed.mockClear()));

describe("attachGeneratedSheet", () => {
  it("copies the finished sheet into the character's own storage and makes it the face sheet", async () => {
    const { supabase, log } = await setup();
    const saved = await save(supabase);

    expect(log.downloads).toEqual([`generations/${U}/${G}.png`]);
    expect(log.uploads).toHaveLength(1);
    const [up] = log.uploads;
    expect(up.bucket).toBe("character-media");
    expect(up.path).toMatch(new RegExp(`^${U}/characters/${C}/[0-9a-f-]{36}\\.jpg$`));
    expect(up.type).toBe("image/jpeg");
    // It was re-encoded as a clean JPEG, like every other upload.
    expect([...up.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    expect((await sharp(up.bytes).metadata()).format).toBe("jpeg");

    expect(log.updates).toEqual([{ face_sheet_path: up.path }]);
    expect(saved.path).toBe(up.path);
    expect(saved.url).toBe(`https://signed.test/character-media/${up.path}`);
    expect(h.enforceRateLimit).toHaveBeenCalledWith(U, "sheet-save", 20, 60);
  });

  it("saves the tattoo setting from the body sheet", async () => {
    const withBox = (tattoos?: boolean) => ({ id: G, kind: "reference_sheet", status: "complete", output_path: `${U}/${G}.png`, expires_at: future(), character_id: C, params: { request: { meta: { sheet: { kind: "body", tattoos } } } } });
    await save((await setup({ gen: withBox(true) } as never)).supabase, { slot: "body_sheet" });
    expect(h.setTattooed).toHaveBeenLastCalledWith(expect.anything(), C, true);
    await save((await setup({ gen: withBox(false) } as never)).supabase, { slot: "body_sheet" });
    expect(h.setTattooed).toHaveBeenLastCalledWith(expect.anything(), C, false);
    h.setTattooed.mockClear();
    // A face sheet only turns it on; an older sheet (no box) leaves it alone.
    await save((await setup({ gen: withBox(false) } as never)).supabase, { slot: "face_sheet" });
    await save((await setup()).supabase, { slot: "body_sheet" });
    expect(h.setTattooed).not.toHaveBeenCalled();
  });

  it("replaces the old face sheet file, but only the face sheet", async () => {
    const { supabase, log } = await setup();
    await save(supabase);
    expect(log.removed).toEqual([{ bucket: "character-media", paths: [`${U}/characters/${C}/old-face.jpg`] }]);
  });

  it("saving a body sheet changes the body sheet and leaves the face sheet alone", async () => {
    const { supabase, log } = await setup();
    await save(supabase, { slot: "body_sheet" });
    expect(Object.keys(log.updates[0])).toEqual(["body_sheet_path"]);
    expect(log.removed[0].paths).toEqual([`${U}/characters/${C}/old-body.jpg`]);
  });

  it("has nothing to remove when the character had no sheet yet", async () => {
    const { supabase, log } = await setup({ character: { id: C, face_sheet_path: null, body_sheet_path: null } });
    await save(supabase);
    expect(log.updates).toHaveLength(1);
    expect(log.removed).toEqual([]);
  });

  it("never deletes a file outside the person's own folder", async () => {
    const { supabase, log } = await setup({ character: { id: C, face_sheet_path: `someone-else/characters/${C}/face.jpg`, body_sheet_path: null } });
    await save(supabase);
    expect(log.removed).toEqual([]);
  });

  it.each([
    ["a generation that isn't a reference sheet", { gen: { id: G, kind: "inject", status: "complete", output_path: "p.png", expires_at: future(), character_id: C } }, /couldn't be found/],
    ["a generation that doesn't exist", { gen: null }, /couldn't be found/],
    ["a sheet still being made", { gen: { id: G, kind: "reference_sheet", status: "processing", output_path: null, expires_at: null, character_id: C } }, /isn't ready/],
    ["a failed sheet", { gen: { id: G, kind: "reference_sheet", status: "failed", output_path: null, expires_at: null, character_id: C } }, /isn't ready/],
    ["a sheet with no file", { gen: { id: G, kind: "reference_sheet", status: "complete", output_path: null, expires_at: future(), character_id: C } }, /isn't ready/],
    ["an expired sheet", { gen: { id: G, kind: "reference_sheet", status: "complete", output_path: "p.png", expires_at: new Date(Date.now() - 1000).toISOString(), character_id: C } }, /expired/],
    ["a sheet with no expiry recorded", { gen: { id: G, kind: "reference_sheet", status: "complete", output_path: "p.png", expires_at: null, character_id: C } }, /expired/],
    ["a sheet made for a different character", { gen: { id: G, kind: "reference_sheet", status: "complete", output_path: "p.png", expires_at: future(), character_id: "11111111-1111-4111-8111-111111111111" } }, /different character/],
    ["a character that isn't theirs", { character: null }, /Character not found/],
    ["a file that can't be loaded", { downloadFails: true }, /Couldn't load/],
  ] as [string, Opts, RegExp][])("refuses %s and changes nothing", async (_name, opts, message) => {
    const { supabase, log } = await setup(opts);
    const err = await save(supabase).catch((e) => e);
    expect(err).toBeInstanceOf(UserFacingError);
    expect(err.message).toMatch(message);
    expect(log.uploads).toEqual([]);
    expect(log.updates).toEqual([]);
    expect(log.removed).toEqual([]);
  });

  it("changes nothing when the file can't be stored", async () => {
    const { supabase, log } = await setup({ uploadFails: true });
    await expect(save(supabase)).rejects.toThrow(/Couldn't save/);
    expect(log.updates).toEqual([]);
    expect(log.removed).toEqual([]);
  });

  it.each([
    ["the database refuses the change", { updateError: true }],
    ["the change matches no character", { updateMatchesNothing: true }],
  ] as [string, Opts][])("removes the new file and keeps the old sheet when %s", async (_name, opts) => {
    const { supabase, log } = await setup(opts);
    await expect(save(supabase)).rejects.toThrow(/Couldn't save/);
    const [up] = log.uploads;
    // Only the file that was just stored is removed; the character's current sheet is still in place.
    expect(log.removed).toEqual([{ bucket: "character-media", paths: [up.path] }]);
  });
});
