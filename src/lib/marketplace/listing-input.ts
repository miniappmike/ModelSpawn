import { z } from "zod";
import { looksSchema } from "./looks";
import { MAX_REFERENCE_PHOTOS } from "@/lib/reference-limits";

/** Plain helpers and rules for the admin "List on marketplace" flow. No server code here, so the editor can use them too. */

export const MIN_PRICE_CENTS = 50;
export const MAX_PRICE_CENTS = 10_000_000;
export const DEFAULT_PRICE_CENTS = 2900;
export const MAX_PREVIEWS = 10;
export const MAX_PREVIEW_UPLOAD_BYTES = 15 * 1024 * 1024;

/** One optional preview video per listing: silent, looping, the first slide on her page (never on the grid cards). */
/** The storage bucket for preview videos (migration 0040): <listing_id>/<file>. */
export const VIDEO_BUCKET = "marketplace-videos";
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
/** Longest clip, checked in the browser before upload (the server has no video tools). */
export const MAX_VIDEO_SECONDS = 30;
/** What the bucket accepts, and the file ending each is stored under. */
export const VIDEO_TYPES = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" } as const;
export type VideoType = keyof typeof VIDEO_TYPES;
export const isVideoType = (t: string): t is VideoType => Object.prototype.hasOwnProperty.call(VIDEO_TYPES, t);

export type ListingStatus = "draft" | "available" | "reserved" | "sold" | "delisted";

/** "29.00" or "$1,299.5" -> 2900 / 129950. Returns null when it isn't a plain amount of money. */
export function dollarsToCents(input: string): number | null {
  const s = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export const centsToDollars = (cents: number) => (cents / 100).toFixed(2);

export const priceCentsSchema = z
  .number()
  .int("Enter a price in dollars and cents.")
  .min(MIN_PRICE_CENTS, "The lowest price is $0.50.")
  .max(MAX_PRICE_CENTS, "The highest price is $100,000.");

export const publicProfileSchema = z.object({
  tagline: z.string().trim().max(120, "The tagline can be up to 120 characters."),
  bio: z.string().trim().max(1200, "The bio can be up to 1,200 characters."),
  tags: z.array(z.string().trim().min(1).max(24, "Each tag can be up to 24 characters.")).max(8, "Use up to 8 tags."),
  /**
   * Legacy internal comparison value, not a substantiated customer-facing benchmark.
   * Preserved for existing listing and bulk price workflows.
   */
  compareCents: z.number().int().min(MIN_PRICE_CENTS).max(MAX_PRICE_CENTS, "The highest price is $100,000.").nullable().optional(),
  /** Her looks, one value per category (hair, skin, eyes), picked from the shared library. */
  looks: looksSchema.optional(),
  // No age: the marketplace doesn't show or ask for one. Zod drops unknown keys, so an old stored age is ignored.
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;

export const detailsSchema = z.object({
  name: z.string().trim().min(1, "Give her a name.").max(80, "The name can be up to 80 characters."),
  priceCents: priceCentsSchema,
  publicProfile: publicProfileSchema,
});
export type ListingDetails = z.infer<typeof detailsSchema>;

/** Where a preview can be copied from on the character. */
/** Her pictures that can become previews: profile photo, both sheets and every reference photo she can have. */
export const PREVIEW_SOURCES = ["profile_photo", "face_sheet", "body_sheet", ...Array.from({ length: MAX_REFERENCE_PHOTOS }, (_, i) => `reference:${i}`)] as [string, ...string[]];
export type PreviewSource = string;

/**
 * Legacy default for internal stored comparison values. Public pricing uses VERIFIED_MODEL_BENCHMARK instead.
 */
export const DEFAULT_COMPARE_CENTS = 19_700;

/** Legacy internal compare value: the listing’s own, else the default. */
export const compareFor = (stored: number | null | undefined): number => (stored && stored > 0 ? stored : DEFAULT_COMPARE_CENTS);

/**
 * How much less she costs than `compareCents`, as a whole percent rounded down (so the tag never claims more than is
 * true), or null when there is nothing worth showing (no comparison, or under 5% less).
 */
export function dealPercent(priceCents: number, compareCents: number | null | undefined): number | null {
  if (!compareCents || !(priceCents > 0) || priceCents >= compareCents) return null;
  const pct = Math.floor(((compareCents - priceCents) / compareCents) * 100);
  return pct >= 5 ? pct : null;
}

/** One-time published 1-of-1 model offer. Not a market average or an equivalent package guarantee. */
export const VERIFIED_MODEL_BENCHMARK = {
  priceCents: 7900,
  checkedOn: "December 30, 2026",
  source: "https://famebase.co/pricing",
} as const;

/** Public tag uses the same source for every listing, irrespective of legacy internal comparison values. */
export function verifiedDealPercent(priceCents: number): number | null {
  const benchmark = VERIFIED_MODEL_BENCHMARK.priceCents;
  if (!Number.isFinite(priceCents) || priceCents <= 0 || priceCents * 100 > benchmark * 95) return null;
  return Math.round(((benchmark - priceCents) / benchmark) * 100);
}

/**
 * A preview made from one of her own pictures remembers which one in its file name (<listing>/<source>.<random>.jpg),
 * so the editor can show which of her pictures are on the listing. Uploaded previews have no source.
 */
export function previewFileName(source: PreviewSource | null, random: string): string {
  return source ? `${source.replace(":", "-")}.${random}.jpg` : `${random}.jpg`;
}

/** The source a preview was made from, read back from its storage path, or null (an upload, or an older preview). */
export function previewSourceOf(path: string): PreviewSource | null {
  const m = /(?:^|\/)(profile_photo|face_sheet|body_sheet|reference-(\d+))\.[^/]+$/.exec(path);
  if (!m) return null;
  return m[2] !== undefined ? `reference:${m[2]}` : m[1];
}

/** Why a listing can't be published yet, in plain words (empty when it can). Mirrors the server's checks. */
export function publishBlockers(x: {
  hasAssets: boolean;
  name: string;
  priceCents: number;
  previewCount: number;
}): string[] {
  const out: string[] = [];
  if (!x.hasAssets) out.push("Add a face sheet, body sheet or reference photo to this character first.");
  if (!x.name.trim()) out.push("Give her a name.");
  if (!(x.priceCents >= MIN_PRICE_CENTS)) out.push("Set a price of at least $0.50.");
  if (x.previewCount < 1) out.push("Add at least one preview picture.");
  return out;
}
