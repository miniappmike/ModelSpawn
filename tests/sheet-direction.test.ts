import { describe, expect, it } from "vitest";
import { sheetPrompts } from "@/lib/ai/prompts/sheets";
import { injectMetaSchema } from "@/lib/inject-meta";

describe("sheet direction", () => {
  for (const kind of ["face", "body"] as const) {
    it(`passes optional ${kind} notes through validation to the prompt`, () => {
      const sheet = { kind, direction: "  Keep freckles  " };
      const options = injectMetaSchema.parse({ sheet }).sheet!;
      expect(sheetPrompts(false, 1, options)[kind]).toContain("<<<Keep freckles>>>");
      expect(injectMetaSchema.safeParse({ sheet: { kind, direction: "x".repeat(501) } }).success).toBe(false);
    });
  }
  it("leaves prompts unchanged for blank notes", () => {
    expect(sheetPrompts(true, 2, { direction: "  " })).toEqual(sheetPrompts(true, 2));
  });
});
