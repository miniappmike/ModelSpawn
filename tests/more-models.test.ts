import { describe, expect, it } from "vitest";
import { looksBeside, pickMoreModels, sharedLooks } from "@/lib/marketplace/more-models";

const model = (id: string, day: number, looks = {}, extra = {}) => ({ id, looks, publishedAt: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`, state: "available" as const, holdActive: false, ...extra });
const ids = (p: { listing: { id: string }; reason: string | null }[]) => p.map((x) => [x.listing.id, x.reason]);

// The four models live on December 26, with their real ranks.
const jada = model("jada", 17, { hair: "Black", skin: "Brown", eyes: "Brown" });
const greta = model("greta", 14, { hair: "Black", skin: "Light", eyes: "Blue" });
const anja = model("anja", 18, { hair: "Gray", skin: "Light", eyes: "Green" });
const lena = model("lena", 21, { hair: "Brown", skin: "Light", eyes: "Brown" });
const all = [jada, greta, anja, lena];
const stats = { jada: { rank: 1 }, greta: { rank: 2 }, lena: { rank: 3 }, anja: { rank: 4 } };

const now = Date.parse("2026-12-26T12:00:00Z");
const DAY = 86_400_000;

describe("pickMoreModels", () => {
  it("shows trending, then new, then the next by rank", () => {
    const p = ids(pickMoreModels(jada, all, stats, { now }));
    expect(p[0]).toEqual(["greta", "Trending"]);
    expect(p[1][1]).toBe("New");
    expect(p.map((x) => x[0]).sort()).toEqual(["anja", "greta", "lena"]);
    expect(p[2][1]).toBeNull();
  });
  it("leads with a similar look when two looks match, whatever the case", () => {
    const twin = model("twin", 2, { hair: "black", skin: "Brown", eyes: "Green" });
    expect(sharedLooks(jada.looks, twin.looks)).toBe(2);
    expect(ids(pickMoreModels(jada, [...all, twin], stats, { now }))[0]).toEqual(["twin", "Similar look"]);
  });
  it("never shows sold or held models, or the one on the page", () => {
    const sold = model("sold", 25, jada.looks, { state: "sold" as const });
    const held = model("held", 25, jada.looks, { holdActive: true });
    expect(pickMoreModels(jada, [jada, sold, held, anja], stats, { now }).map((p) => p.listing.id)).toEqual(["anja"]);
    expect(pickMoreModels(jada, [jada], stats, { now })).toEqual([]);
  });
  it("works before anyone has a rank, and doesn't call an old listing new", () => {
    expect(pickMoreModels(jada, all, {}, { now }).map((p) => p.reason)).toEqual(["New", null, null]);
    expect(pickMoreModels(jada, all, {}, { now: now + 60 * DAY }).every((p) => p.reason === null)).toBe(true);
  });

  // 60 models: m0 ranks 1st, and the newest are the ones ranked last.
  const many = Array.from({ length: 60 }, (_, i) => ({ ...model(`m${i}`, 1, { hair: `Hair${i % 6}`, skin: `Skin${i % 6}`, eyes: `Eyes${i % 7}` }), publishedAt: new Date(now - (60 - i) * DAY / 4).toISOString() }));
  const ranks = Object.fromEntries(many.map((m, i) => [m.id, { rank: i + 1 }]));
  it("keeps the same picks all day, and rotates each spot day by day", () => {
    const seen = [new Set<string>(), new Set<string>(), new Set<string>()];
    for (let d = 0; d < 60; d++) {
      const at = now + d * DAY;
      const p = pickMoreModels(many[30], many, ranks, { now: at });
      expect(pickMoreModels(many[30], many, ranks, { now: at + DAY / 3 })).toEqual(p);
      expect(new Set(p.map((x) => x.listing.id)).size).toBe(3);
      expect(sharedLooks(many[30].looks, p[0].listing.looks)).toBeGreaterThanOrEqual(2);
      expect(ranks[p[1].listing.id].rank).toBeLessThanOrEqual(10);
      expect(Number(p[2].listing.id.slice(1))).toBeGreaterThanOrEqual(50);
      p.forEach((x, i) => seen[i].add(x.listing.id));
    }
    for (const s of seen) expect(s.size).toBeGreaterThanOrEqual(7);
  });
  it("shows different faces on different pages the same day", () => {
    const trending = new Set(many.slice(20, 50).map((m) => pickMoreModels(m, many, ranks, { now })[1].listing.id));
    expect(trending.size).toBeGreaterThanOrEqual(6);
  });
});

describe("looksBeside", () => {
  it("moves her looks under her bio when her name is long", () => {
    expect(looksBeside("Jada Laurent")).toBe("2xl");
    expect(looksBeside("Anja Lindholm")).toBe("2xl");
    expect(looksBeside("Mila")).toBe("xl");
    expect(looksBeside("Alexandria Montgomery")).toBe("never");
    expect(looksBeside("Maria Isabella Fernandez-Castellanos")).toBe("never");
  });
});
