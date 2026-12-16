import { describe, expect, it } from "vitest";
import { aloneInFrame, parseVibes, vibesPrompt } from "@/lib/ai/prompts/vibes";
import { VIBES_CREDITS } from "@/lib/plans";
import { VIBE_SHOTS } from "@/lib/vibes-meta";

describe("vibes prompt", () => {
  const p = vibesPrompt({ n: VIBE_SHOTS, recent: ["hand on hip"], inspo: ["peace sign"] });

  it("reads the vibe, never the person in the photo", () => {
    expect(p).toContain("ONLY a mood reference");
    expect(p).toMatch(/Never describe or reuse the face, hair, skin, body/);
    expect(p).toMatch(/may be a different person/);
  });

  it("does not turn a selfie photo into a set of selfies", () => {
    expect(p).toMatch(/How the photo was taken is NOT the vibe/);
    expect(p).toMatch(/At most two shots in the whole set are selfies/);
  });

  it("keeps her alone in every shot", () => {
    expect(p).toMatch(/SHE IS ALONE IN EVERY SHOT/);
    expect(p).toMatch(/never write "taken by a friend"/);
  });

  it("asks for photographer-style poses and passes recent poses and the direction", () => {
    expect(p).toMatch(/where her weight sits, how her hips and shoulders turn/);
    expect(p).toContain("hand on hip");
    const q = vibesPrompt({ n: 10, note: "one beach shot <<<x>>>", spice: 3 });
    expect(q).toContain("one beach shot x");
    expect(q).toMatch(/SPICE 3 of 4/);
  });

  it("costs 3 tokens for 10 shots", () => {
    expect(VIBES_CREDITS).toBe(3);
    expect(VIBE_SHOTS).toBe(10);
  });
});

describe("parseVibes", () => {
  const brief = "She leans on the rail of the stands, weight on her right leg, left hand on the rail, laughing, shot from a few rows back with a long lens in soft afternoon light.";

  it("reads the vibe and the shots, and caps the list", () => {
    const shots = Array.from({ length: 12 }, (_, i) => ({ title: `Shot ${i}`, camera: "photographer, wide", summary: "white tank, stadium", pose: "leaning on rail", brief }));
    const r = parseVibes({ vibe: { title: "gym and wellness creator", summary: "Fit and fresh.", tags: ["Athletic", "Wellness", 3] }, shots }, 10);
    expect(r.vibe).toEqual({ title: "gym and wellness creator", summary: "Fit and fresh.", tags: ["Athletic", "Wellness"] });
    expect(r.shots).toHaveLength(10);
    expect(r.shots[0]).toMatchObject({ title: "Shot 0", camera: "photographer, wide", pose: "leaning on rail" });
    expect(r.shots[0].brief).toMatch(/She is alone in the frame\.$/);
  });

  it("skips shots without a brief and fails with none", () => {
    expect(parseVibes({ shots: [{ title: "x" }, { brief }] }, 10).shots).toHaveLength(1);
    expect(() => parseVibes({ shots: [] }, 10)).toThrow();
    expect(parseVibes({ shots: [{ brief }] }, 10).vibe.title).toBe("Her vibe");
  });
});

describe("aloneInFrame", () => {
  it("takes a friend out of the shot", () => {
    const t = aloneInFrame("A candid photo taken by a friend as she walks across the plaza with a coffee, loose ponytail swinging behind her.");
    expect(t).not.toMatch(/friend/i);
    expect(t).toMatch(/taken from a distance/);
    expect(t).toMatch(/She is alone in the frame\.$/);
    expect(aloneInFrame("She laughs with her boyfriend at the cafe table, both hands round a cup, window light from the left.")).not.toMatch(/boyfriend/i);
  });

  it("leaves short labels and briefs that already say it alone", () => {
    expect(aloneInFrame("Candid, from a distance")).toBe("Candid, from a distance");
    const done = "She stands at the end of the pier at golden hour, alone in the frame, weight on her left leg.";
    expect(aloneInFrame(done)).toBe(done);
  });
});
