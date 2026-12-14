import { describe, expect, it } from "vitest";
import { freeSlug, isSlug, isUuid, listingPath, slugFitsName, slugify } from "@/lib/marketplace/slug";
import { jsonLdScript, listingDescription, listingJsonLd, listingKeywords, listingTitle, looksFrom } from "@/lib/marketplace/listing-seo";

describe("slugify", () => {
  it("makes first-last addresses", () => {
    expect(slugify("Sienna Rossi")).toBe("sienna-rossi");
    expect(slugify("  Zoë  O'Neil! ")).toBe("zoe-o-neil");
    expect(slugify("Nova")).toBe("nova");
  });
  it("never returns an empty slug", () => {
    expect(slugify("!!!")).toBe("model");
    expect(slugify("李")).toBe("model");
  });
  it("keeps it short and well formed", () => {
    const s = slugify("a".repeat(50) + " " + "b".repeat(50));
    expect(s.length).toBeLessThanOrEqual(60);
    expect(isSlug(s)).toBe(true);
  });
});

describe("freeSlug", () => {
  it("adds -2, -3 when the name is taken", () => {
    expect(freeSlug("Sienna", [])).toBe("sienna");
    expect(freeSlug("Sienna", ["sienna"])).toBe("sienna-2");
    expect(freeSlug("Sienna", ["sienna", "sienna-2", "sienna-3"])).toBe("sienna-4");
  });
});

describe("slugFitsName", () => {
  it("accepts the name's slug with or without a number", () => {
    expect(slugFitsName("sienna-rossi", "Sienna Rossi")).toBe(true);
    expect(slugFitsName("sienna-rossi-2", "Sienna Rossi")).toBe(true);
    expect(slugFitsName("sienna", "Sienna Rossi")).toBe(false);
    expect(slugFitsName(null, "Sienna")).toBe(false);
  });
});

describe("listingPath", () => {
  it("uses the slug, else the id", () => {
    expect(listingPath({ id: "abc", slug: "nova" })).toBe("/marketplace/nova");
    expect(listingPath({ id: "abc", slug: null })).toBe("/marketplace/abc");
  });
  it("tells ids from slugs", () => {
    expect(isUuid("44444444-4444-4444-8444-444444444444")).toBe(true);
    expect(isUuid("sienna-rossi")).toBe(false);
  });
});

const L = {
  id: "44444444-4444-4444-8444-444444444444",
  slug: "sienna-rossi",
  name: "Sienna Rossi",
  priceCents: 14900,
  state: "available" as const,
  tagline: "Rooftop golden hour",
  bio: "",
  tags: ["Red hair", "green eyes", "Olive skin", "streetwear"],
  publishedAt: "2026-12-01T00:00:00Z",
};

describe("listing SEO", () => {
  it("reads her looks from tags", () => {
    expect(looksFrom(L.tags)).toEqual({ hair: "Red", eyes: "green", skin: "Olive" });
  });
  it("writes a description with name, looks, tagline and price, under 160 characters", () => {
    const d = listingDescription(L);
    expect(d).toContain("Sienna Rossi: red hair, green eyes, olive skin.");
    expect(d).toContain("Rooftop golden hour.");
    expect(d).toContain("$149");
    expect(d.length).toBeLessThanOrEqual(160);
  });
  it("says sold when she is sold", () => {
    expect(listingDescription({ ...L, state: "sold" })).toContain("now sold");
    expect(listingTitle({ ...L, state: "sold" })).toBe("Sienna Rossi · Sold AI Model");
  });
  it("keeps long descriptions within 160 characters", () => {
    const d = listingDescription({ ...L, tagline: "word ".repeat(60) });
    expect(d.length).toBeLessThanOrEqual(160);
  });
  it("lists tags as keywords without repeats", () => {
    const k = listingKeywords(L);
    expect(k).toContain("streetwear");
    expect(k.filter((w) => w.toLowerCase() === "red hair")).toHaveLength(1);
  });
  it("builds Product JSON-LD with price, availability and looks", () => {
    const ld = listingJsonLd(L, "https://modelspawn.com/marketplace/sienna-rossi/share-image") as { "@graph": Record<string, unknown>[] };
    const product = ld["@graph"][0] as { url: string; offers: { price: string; availability: string }; additionalProperty: { name: string; value: string }[] };
    expect(product.url).toBe("https://modelspawn.com/marketplace/sienna-rossi");
    expect(product.offers.price).toBe("149.00");
    expect(product.offers.availability).toBe("https://schema.org/InStock");
    expect(product.additionalProperty.map((p) => p.name)).toEqual(["Hair color", "Eye color", "Skin tone"]);
    expect((listingJsonLd({ ...L, state: "sold" }, null)["@graph"][0] as { offers: { availability: string } }).offers.availability).toBe("https://schema.org/SoldOut");
  });
  it("escapes < so the script tag can't be closed early", () => {
    expect(jsonLdScript({ a: "</script>" })).not.toContain("</script>");
  });
});
