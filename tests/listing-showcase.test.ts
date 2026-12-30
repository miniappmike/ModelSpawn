import { describe, expect, it } from "vitest";
import { compareFor, dealPercent, previewFileName, previewSourceOf, publicProfileSchema, VERIFIED_MODEL_BENCHMARK, verifiedDealPercent } from "@/lib/marketplace/listing-input";

describe("dealPercent", () => {
  it("rounds down, so the tag never claims more than is true", () => {
    expect(dealPercent(14900, 24900)).toBe(40); // 40.16%
    expect(dealPercent(19900, 24900)).toBe(20); // 20.08%
  });
  it("shows nothing without a comparison, at or above it, or under 5% less", () => {
    expect(dealPercent(14900, null)).toBeNull();
    expect(dealPercent(14900, undefined)).toBeNull();
    expect(dealPercent(24900, 24900)).toBeNull();
    expect(dealPercent(29900, 24900)).toBeNull();
    expect(dealPercent(23900, 24900)).toBeNull(); // 4%
    expect(dealPercent(23600, 24900)).toBe(5);
  });
});

describe("preview file names remember their source", () => {
  const L = "44444444-4444-4444-8444-444444444445";
  it("round-trips each kind of source", () => {
    for (const src of ["profile_photo", "face_sheet", "body_sheet", "reference:0", "reference:9"]) {
      expect(previewSourceOf(`${L}/${previewFileName(src, "abc-123")}`)).toBe(src);
    }
  });
  it("uploads and older previews have no source", () => {
    expect(previewSourceOf(`${L}/${previewFileName(null, "abc-123")}`)).toBeNull();
    expect(previewSourceOf(`${L}/0f1e2d3c-aaaa-4bbb-8ccc-123456789012.jpg`)).toBeNull();
    expect(previewSourceOf(`${L}/cover.png`)).toBeNull();
  });
});

describe("compareCents in the public profile", () => {
  it("is optional and can be cleared", () => {
    expect(publicProfileSchema.parse({ tagline: "", bio: "", tags: [] }).compareCents).toBeUndefined();
    expect(publicProfileSchema.parse({ tagline: "", bio: "", tags: [], compareCents: null }).compareCents).toBeNull();
    expect(publicProfileSchema.parse({ tagline: "", bio: "", tags: [], compareCents: 24900 }).compareCents).toBe(24900);
  });
  it("refuses a nonsense amount", () => {
    expect(publicProfileSchema.safeParse({ tagline: "", bio: "", tags: [], compareCents: 10 }).success).toBe(false);
  });
});

describe("the default comparison", () => {
  it("retains the legacy $197 internal default unless the listing sets its own", () => {
    expect(compareFor(null)).toBe(19700);
    expect(compareFor(undefined)).toBe(19700);
    expect(compareFor(24900)).toBe(24900);
    expect(dealPercent(14900, compareFor(null))).toBe(24); // 24.37%
    expect(dealPercent(19700, compareFor(null))).toBeNull();
  });
});


describe("verified customer-facing comparison", () => {
  it("uses the sourced $79 offer and rounds $49.99 to 37%", () => {
    expect(VERIFIED_MODEL_BENCHMARK.priceCents).toBe(7900);
    expect(VERIFIED_MODEL_BENCHMARK.source).toBe("https://famebase.co/pricing");
    expect(VERIFIED_MODEL_BENCHMARK.checkedOn).toBe("December 30, 2026");
    expect(verifiedDealPercent(4999)).toBe(37);
  });
  it("never uses a legacy per-listing reference price as its public benchmark", () => {
    expect(dealPercent(4999, compareFor(24900))).toBe(79);
    expect(verifiedDealPercent(4999)).toBe(37);
  });
  it("hides invalid prices, prices near the benchmark and prices at or above it", () => {
    for (const price of [0, -1, NaN, Infinity, 7506, 7899, 7900, 10000]) {
      expect(verifiedDealPercent(price)).toBeNull();
    }
    expect(verifiedDealPercent(7505)).toBe(5);
  });
});
