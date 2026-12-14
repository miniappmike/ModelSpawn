import { describe, expect, it } from "vitest";
import { buildLibrary, lookWords, normalizeLook, readLooks } from "@/lib/marketplace/looks";
import { lookCounts, marketQuery, matchesFilter, parseFilter, savedAgo, sortListings, type PublicListing } from "@/lib/marketplace/view";
import { splitName } from "@/lib/marketplace/slug";
import { fullName } from "@/lib/characters";

const L = (id: string, o: Partial<PublicListing> = {}): PublicListing => ({
  id, slug: null, looks: {}, name: id, priceCents: 2900, status: "available", state: "available", holdActive: false, publishedAt: "2026-01-10T00:00:00Z",
  soldAt: null, tagline: "", bio: "", tags: [], images: [], ...o,
});

describe("looks", () => {
  it("normalizes to Title Case and trims", () => expect(normalizeLook("  strawberry   BLONDE ")).toBe("Strawberry Blonde"));
  it("reads only known categories and drops empty ones", () =>
    expect(readLooks({ hair: "pink", eyes: " ", nose: "small", skin: 3 })).toEqual({ hair: "Pink" }));
  it("reads nothing from junk", () => expect(readLooks(null)).toEqual({}));
  it("lists look words in category order", () => expect(lookWords({ eyes: "Grey", hair: "Pink" })).toEqual(["Pink hair", "Grey eyes"]));

  it("pools looks across listings: drafts add the tag but aren't counted, sold ones count both ways", () => {
    const lib = buildLibrary([
      { looks: { hair: "Pink" }, status: "available" },
      { looks: { hair: "pink" }, status: "sold" },
      { looks: { hair: "Teal" }, status: "draft" },
    ]);
    const pink = lib.hair.find((t) => t.value.toLowerCase() === "pink")!;
    expect(pink).toMatchObject({ count: 2, sold: 1 });
    expect(lib.hair.find((t) => t.value === "Teal")).toMatchObject({ count: 0 });
    expect(lib.hair[0].value.toLowerCase()).toBe("pink");
  });

  it("starts empty: only looks that were added are offered", () => {
    expect(buildLibrary([])).toEqual({ hair: [], skin: [], eyes: [] });
    expect(buildLibrary([{ looks: { eyes: "Violet" }, status: "available" }]).eyes.map((t) => t.value)).toEqual(["Violet"]);
  });
});

describe("shopper filters", () => {
  const nova = L("nova", { name: "Nova", looks: { hair: "Red", eyes: "Green" }, tags: ["Fitness"] });
  const sienna = L("sienna", { name: "Sienna Rossi", looks: { hair: "Black", eyes: "Brown" }, tagline: "Italian travel creator" });
  const ava = L("ava", { name: "Ava", looks: { hair: "Red", eyes: "Brown" } });

  it("parses looks and search from the address", () =>
    expect(parseFilter({ hair: "Red,black,red", eyes: "", q: "travel" })).toEqual({ looks: { hair: ["red", "black"] }, q: "travel" }));
  it("puts filters in the address with readable commas", () =>
    expect(marketQuery({ filter: { looks: { hair: ["red", "black"] }, q: "fit" } })).toBe("?hair=red,black&q=fit"));
  it("leaves the address empty with no filters", () => expect(marketQuery({ filter: { looks: {}, q: " " } })).toBe(""));

  it("ORs looks within a category and ANDs across categories", () => {
    const f = { looks: { hair: ["red", "black"], eyes: ["brown"] }, q: "" };
    expect([nova, sienna, ava].filter((l) => matchesFilter(l, f)).map((l) => l.id)).toEqual(["sienna", "ava"]);
  });
  it("searches names, taglines, tags and looks", () => {
    expect(matchesFilter(sienna, { looks: {}, q: "travel" })).toBe(true);
    expect(matchesFilter(nova, { looks: {}, q: "fitness" })).toBe(true);
    expect(matchesFilter(nova, { looks: {}, q: "red hair" })).toBe(true);
    expect(matchesFilter(ava, { looks: {}, q: "travel" })).toBe(false);
  });
  it("a search narrows the list but keeps the chosen sort order", () => {
    const f = { looks: {}, q: "red" };
    const stats = { ava: { views: 0, likes: 1, rank: null }, nova: { views: 0, likes: 9, rank: null } };
    const out = sortListings([ava, nova, sienna].filter((l) => matchesFilter(l, f)), stats, "liked");
    expect(out.map((l) => l.id)).toEqual(["nova", "ava"]);
  });
  it("counts each look among the shown personas", () =>
    expect(lookCounts([nova, sienna, ava]).hair.map((t) => [t.value, t.count])).toEqual([["Red", 2], ["Black", 1]]));
});

describe("drafts", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  it("says how long ago a draft was saved", () => {
    expect(savedAgo("2026-12-14T11:59:40Z", now)).toBe("just now");
    expect(savedAgo("2026-12-14T11:58:00Z", now)).toBe("2 min ago");
    expect(savedAgo("2026-12-14T09:00:00Z", now)).toBe("3 hours ago");
    expect(savedAgo("2026-12-13T09:00:00Z", now)).toBe("yesterday");
    expect(savedAgo(null, now)).toBe("");
  });
});

describe("names", () => {
  it("joins first and last name", () => {
    expect(fullName({ name: "Ava", last_name: "Monroe" })).toBe("Ava Monroe");
    expect(fullName({ name: "Ava", last_name: null })).toBe("Ava");
    expect(fullName({ name: "Ava", last_name: "  " })).toBe("Ava");
  });
  it("splits a long name into first name and the rest", () => {
    expect(splitName("Anastasia Valentina  Montgomery-Rousseau")).toEqual(["Anastasia", "Valentina Montgomery-Rousseau"]);
    expect(splitName("Nova")).toEqual(["Nova", ""]);
  });
});
