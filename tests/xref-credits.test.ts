import { describe, expect, it } from "vitest";
import { IMAGE_CREDITS, XREF_CREDITS, imageTokens } from "@/lib/plans";

describe("imageTokens", () => {
  it("is the size's price with no X references", () => {
    expect(imageTokens("1k")).toBe(IMAGE_CREDITS["1k"]);
    expect(imageTokens("2k", 0)).toBe(IMAGE_CREDITS["2k"]);
  });
  it("adds XREF_CREDITS for each X Reference photo", () => {
    expect(XREF_CREDITS).toBe(3);
    expect(imageTokens("1k", 1)).toBe(5);
    expect(imageTokens("1.5k", 5)).toBe(18);
  });
});
