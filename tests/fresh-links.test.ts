import { describe, expect, it } from "vitest";
import { linksStale, REFRESH_AFTER_MS } from "@/components/marketplace/fresh-links";

describe("marketplace fresh links", () => {
  it("asks for new links before the one-hour signed links run out", () => {
    expect(REFRESH_AFTER_MS).toBeLessThan(60 * 60 * 1000);
    expect(linksStale(0, REFRESH_AFTER_MS - 1)).toBe(false);
    expect(linksStale(0, REFRESH_AFTER_MS)).toBe(true);
    expect(linksStale(0, 2 * 60 * 60 * 1000)).toBe(true);
  });
});
