import { beforeEach, describe, expect, it, vi } from "vitest";
import { readBrowseSpot, saveBrowseSpot } from "@/lib/marketplace/browse-spot";

describe("browse spot", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("returns the spot once, for the same list only", () => {
    saveBrowseSpot({ list: "available?sort=trending", listingId: "a", scrollY: 240 });
    expect(readBrowseSpot("sold")).toBeNull();
    saveBrowseSpot({ list: "available?sort=trending", listingId: "a", scrollY: 240 });
    expect(readBrowseSpot("available?sort=trending")).toMatchObject({ listingId: "a", scrollY: 240 });
    expect(readBrowseSpot("available?sort=trending")).toBeNull();
  });

  it("ignores an old spot", () => {
    saveBrowseSpot({ list: "available", listingId: null, scrollY: 10 });
    expect(readBrowseSpot("available", Date.now() + 31 * 60 * 1000)).toBeNull();
  });
});
