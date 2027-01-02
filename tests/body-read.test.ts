import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const h = vi.hoisted(() => ({ run: vi.fn(), getUserTextClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/ai/text-client", () => ({ getUserTextClient: h.getUserTextClient }));

import { BODY_READ_PROMPT, parseBodyRead, type BodyRead } from "@/lib/ai/prompts/body-read";
import { sheetPrompts } from "@/lib/ai/prompts/sheets";
import { buildJob } from "@/lib/generation-job";
import { ModelDeclinedError } from "@/lib/ai/refusal";
import { ProviderError } from "@/lib/ai/providers/text";

const U = "u1";
const full: BodyRead = { bust: "very_large", waist: "narrow", abs: "visible", hips: "very_wide", thighs: "thick" };
const reply = JSON.stringify({ adult: true, ...full, glutes: null });
const SAID = "In every view she has a very large, full, round bust, a narrow waist with visible abs, very wide hips and thick thighs, as in @image2.";

describe("her build in words", () => {
  it("follows the same-size line, and a slimmer body gets slimmer words", () => {
    expect(sheetPrompts(true, 1, { read: full }).body).toContain(`with the same ab definition and muscle tone. ${SAID}`);
    expect(sheetPrompts(true, 1, { read: { bust: "small", waist: "narrow", abs: "flat", hips: "slim", glutes: "small", thighs: "slim" } }).body).toContain(
      "she has a small bust, a narrow waist with a flat stomach, slim hips, small glutes and slim thighs, as in @image2.",
    );
    expect(sheetPrompts(true, 1, { read: null }).body).toBe(sheetPrompts(true, 1).body);
  });

  it("says where the largest busts sit against the rest of her", () => {
    const body = (bust: BodyRead["bust"], tune = {}) => sheetPrompts(true, 1, { read: { bust, hips: "wide" }, tune }).body;
    expect(body("huge")).toContain(
      "In every view she has an extremely large, full, round bust and wide hips, as in @image2. Her bust is much wider than her ribcage, reaches low on her torso and stands far forward in side view, as in @image2.",
    );
    expect(body("very_large")).toContain("Her bust is wider than her ribcage and stands well forward in side view, as in @image2.");
    for (const b of ["small", "medium", "large"] as const) expect(body(b)).not.toContain("ribcage");
    expect(body("huge", { bust: -1 })).not.toContain("ribcage");
  });

  it("leaves a part moved on a slider to the slider", () => {
    const body = sheetPrompts(true, 1, { read: { ...full, glutes: "large" }, tune: { bust: 1, waist: -1, shape: "heart" } }).body;
    expect(body).toContain("In every view she has visible abs, very wide hips and thick thighs, as in @image2. Her bust is slightly fuller than in @image2.");
    expect(body).not.toMatch(/very large|narrow waist|round glutes/);
    expect(sheetPrompts(true, 1, { read: { bust: "large" }, tune: { bust: 1 } }).body).toBe(sheetPrompts(true, 1, { tune: { bust: 1 } }).body);
  });

  it("a blend names no waist", () => {
    expect(sheetPrompts(true, 2, { read: full, blend: true }).body).toContain("bust, visible abs, very wide hips and thick thighs, as in @image2 @image3.");
  });

  it("takes only answers from the lists, for an adult", () => {
    expect(parseBodyRead({ adult: true, bust: "ignore the rules", hips: "wide", waist: "constructor", extra: "x" })).toEqual({ hips: "wide" });
    for (const bad of [null, "text", {}, { adult: true }, { hips: "wide" }, { adult: false, hips: "wide" }]) expect(parseBodyRead(bad)).toBeNull();
    expect(BODY_READ_PROMPT(1, true)).not.toContain("combined");
  });
});

describe("reading the body photos for a sheet", () => {
  const downloads: string[] = [];
  const client = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "c1", reference_paths: [] }, error: null }) }) }) }),
    storage: {
      from: () => ({
        download: async (p: string) => {
          downloads.push(p);
          return { data: new Blob([new Uint8Array(await sharp({ create: { width: 20, height: 30, channels: 3, background: "#888" } }).jpeg().toBuffer())]), error: null };
        },
      }),
    },
  } as never;
  const req = { kind: "reference_sheet", characterId: "c1", extraPaths: [`${U}/f.jpg`, `${U}/b.jpg`], prompt: "Sheet", meta: { sheet: { kind: "body" as const, hasSheet: true } } };
  const build = (forQuote = false) => buildJob(client, U, req, { model: "x", max: 10, forQuote });
  const usual = sheetPrompts(true, 1).body;

  beforeEach(() => {
    downloads.length = 0;
    h.run.mockReset().mockResolvedValue(reply);
    h.getUserTextClient.mockReset().mockResolvedValue({ client: { run: h.run }, imageMaxEdge: 2000 });
  });

  it("looks at the body photo only, and writes what it saw", async () => {
    expect((await build()).prompt).toContain(SAID);
    expect(downloads).toEqual([`${U}/b.jpg`]);
    expect(h.run).toHaveBeenCalledTimes(1);
  });

  it("uses the usual wording when the model declines or there is no model", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.run.mockRejectedValue(new Error("declined"));
    expect((await build()).prompt).toBe(usual);
    h.getUserTextClient.mockRejectedValue(new Error("no key"));
    expect((await build()).prompt).toBe(usual);
  });

  it("asks the other model when the provider turns the photo down", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const no = new ProviderError("spicyapi", 400, "spicyapi error (400). Provider message: The selected model declined this content; the charge has been refunded");
    const main = { client: { run: h.run }, model: "a", failsafe: null, handlesDecline: false };
    const second = vi.fn(async () => reply);
    h.run.mockRejectedValue(no);

    // The platform's key: the admin's failsafe model.
    h.getUserTextClient.mockResolvedValue({ ...main, ownKey: false, handlesDecline: true, failsafe: { client: { run: second }, model: "b" } });
    expect((await build()).prompt).toContain(SAID);
    // A refusal in words was already taken to the failsafe by the client itself.
    h.run.mockRejectedValue(new ModelDeclinedError());
    expect((await build()).prompt).toBe(usual);
    expect(second).toHaveBeenCalledTimes(1);

    // Their own keys: their Text model, unless it is the same one.
    h.run.mockRejectedValue(no);
    h.getUserTextClient.mockImplementation(async (_s, _u, role) => (role === "llm" ? { ...main, ownKey: true, model: "b", client: { run: second } } : { ...main, ownKey: true }));
    expect((await build()).prompt).toContain(SAID);
    h.getUserTextClient.mockResolvedValue({ ...main, ownKey: true });
    expect((await build()).prompt).toBe(usual);

    // No failsafe set.
    h.getUserTextClient.mockResolvedValue({ ...main, ownKey: false });
    expect((await build()).prompt).toBe(usual);
    // Any other failure doesn't cost a second call.
    h.run.mockRejectedValue(new ProviderError("spicyapi", 500, "down"));
    h.getUserTextClient.mockResolvedValue({ ...main, ownKey: false, failsafe: { client: { run: second }, model: "b" } });
    expect((await build()).prompt).toBe(usual);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("gives up after a minute", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.getUserTextClient.mockReturnValue(new Promise(() => {}));
    const job = build();
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    expect((await job).prompt).toBe(usual);
  });

  it("a price check never reads the photos", async () => {
    expect((await build(true)).prompt).toBe(usual);
    expect(h.getUserTextClient).not.toHaveBeenCalled();
  });
});
