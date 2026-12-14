/**
 * Her looks: one value per category (Hair color, Skin tone, Eye color), picked from a library that grows as listings are
 * tagged. Stored on the listing in public_profile.looks. Plain helpers, safe in client and server code.
 * To add a category later, add it to LOOK_CATEGORIES (and, if you like, starter values and swatches).
 */
import { z } from "zod";

export const LOOK_CATEGORIES = [
  { key: "hair", label: "Hair color", short: "Hair", noun: "hair" },
  { key: "skin", label: "Skin tone", short: "Skin", noun: "skin" },
  { key: "eyes", label: "Eye color", short: "Eyes", noun: "eyes" },
] as const;
export type LookKey = (typeof LOOK_CATEGORIES)[number]["key"];
export type Looks = Partial<Record<LookKey, string>>;
export const LOOK_KEYS = LOOK_CATEGORIES.map((c) => c.key) as LookKey[];
export const MAX_LOOK_LENGTH = 24;

/** Offered from day one (count 0) so the cloud isn't empty before anything is tagged. */
const STARTERS: Record<LookKey, string[]> = {
  hair: ["Black", "Brunette", "Blonde", "Red", "Auburn", "Pink", "Platinum"],
  skin: ["Fair", "Light", "Olive", "Tan", "Brown", "Deep"],
  eyes: ["Brown", "Blue", "Green", "Hazel", "Grey", "Amber"],
};

// Swatch colors by name (any category). Unknown names get a neutral dot.
const SWATCH: Record<string, string> = {
  black: "#1b1716", "jet black": "#141212", brunette: "#5a3a26", brown: "#6b4528", "dark brown": "#3d2617", "light brown": "#8a6343",
  chestnut: "#6e3b22", blonde: "#d9c3a0", "dirty blonde": "#b59c74", "honey blonde": "#c9a26a", "strawberry blonde": "#d8a07f", "ash blonde": "#cbbfa6",
  platinum: "#e8e4dc", white: "#ecebe8", silver: "#b9bcc4", grey: "#8d939c", gray: "#8d939c", red: "#a8402b", ginger: "#b8542c", copper: "#b0592e",
  auburn: "#7d3a22", pink: "#f08bb4", purple: "#8a5cc2", lavender: "#b9a3e3", blue: "#5b86b8", teal: "#3c8c8c", green: "#5f8a5a", hazel: "#8c6e3c",
  amber: "#b07a2e", violet: "#7b5fc2", ombre: "#9a7a5a",
  porcelain: "#f6e3d8", ivory: "#f3dccb", fair: "#f1d7c6", light: "#e6c0a2", medium: "#d1a27c", olive: "#c59d72", tan: "#b07f55", caramel: "#a8703f",
  "light brown skin": "#a87a55", deep: "#4d3224", ebony: "#3a261b", dark: "#5a3b2a",
};
export function swatchFor(value: string): string {
  return SWATCH[value.trim().toLowerCase()] ?? "#4b4b55";
}

/** "  strawberry   BLONDE " -> "Strawberry Blonde". Empty when nothing is left. */
export function normalizeLook(v: string): string {
  return v
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LOOK_LENGTH)
    .trim()
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export const looksSchema = z
  .object(Object.fromEntries(LOOK_KEYS.map((k) => [k, z.string().trim().max(MAX_LOOK_LENGTH, "Each look can be up to 24 characters.").optional()])) as Record<LookKey, z.ZodOptional<z.ZodString>>)
  .partial();

/** Reads looks from stored JSON: only known categories, normalized, empty ones dropped. */
export function readLooks(raw: unknown): Looks {
  const out: Looks = {};
  if (!raw || typeof raw !== "object") return out;
  for (const k of LOOK_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "string" && normalizeLook(v)) out[k] = normalizeLook(v);
  }
  return out;
}

export interface LibraryTag {
  value: string;
  /** Listed models with it (for sale, sold, held or delisted; drafts don't count). */
  count: number;
  sold: number;
  swatch: string;
}
export type LookLibrary = Record<LookKey, LibraryTag[]>;

/**
 * The shared library: every value ever used, per category, with how many listed models have it (sold and unsold).
 * Starter values are included with 0. Most used first, then A to Z.
 */
export function buildLibrary(rows: { looks: Looks; status: string }[]): LookLibrary {
  const lib = {} as LookLibrary;
  for (const k of LOOK_KEYS) {
    const m = new Map<string, LibraryTag>();
    const add = (value: string) => {
      const key = value.toLowerCase();
      if (!m.has(key)) m.set(key, { value, count: 0, sold: 0, swatch: swatchFor(value) });
      return m.get(key)!;
    };
    for (const s of STARTERS[k]) add(s);
    for (const r of rows) {
      const v = r.looks[k];
      if (!v) continue;
      const t = add(v);
      if (r.status === "draft") continue;
      t.count++;
      if (r.status === "sold") t.sold++;
    }
    lib[k] = [...m.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }
  return lib;
}

/** "Pink hair, fair skin, grey eyes" style words for search and SEO, in category order. */
export function lookWords(l: Looks): string[] {
  return LOOK_CATEGORIES.flatMap((c) => (l[c.key] ? [`${l[c.key]} ${c.noun}`] : []));
}
