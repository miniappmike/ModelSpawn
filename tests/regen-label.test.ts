import { describe, expect, it } from "vitest";
import { regenLabel, regenRoot } from "@/lib/regen-label";

describe("Regenerate labels", () => {
  it("counts x1, x2, x3 from the first image, also when a regeneration is regenerated", () => {
    expect(regenLabel("a", "Vibes").label).toBe("Regenerate x1");
    expect(regenLabel("a", "Vibes").label).toBe("Regenerate x2");
    const { label, root } = regenLabel("a", "Vibes");
    expect(label).toBe("Regenerate x3");
    regenRoot.set("b", root); // "b" is the x3 image
    expect(regenLabel("b", label).label).toBe("Regenerate x4");
  });
  it("goes on from a label read back after a reload, and from old (again) labels", () => {
    expect(regenLabel("c", "Regenerate x5").label).toBe("Regenerate x6");
    expect(regenLabel("d", "vibes (again) (again) (again)").label).toBe("Regenerate x4");
  });
});
