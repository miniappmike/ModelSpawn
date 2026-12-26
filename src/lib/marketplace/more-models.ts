/**
 * Which other models a listing page suggests under "More Models". Plain helpers, safe in client and server code.
 *
 * Only models still for sale, never the one on the page. Three spots, each rotating daily (owner, Dec 26), so with many
 * models the same faces don't sit on every page and keep themselves on top:
 *   1. a similar look: among the 10 closest who share at least two of hair, skin and eyes;
 *   2. trending: among the top 10 ranked;
 *   3. new: among the 10 newest.
 * A spot with nobody goes to whoever ranks next. In a small marketplace "top 10" and "10 newest" mean at most half of it.
 */
import { LOOK_KEYS, type Looks } from "./looks";
import type { ListingStat, PublicListing } from "./view";

export const MORE_MODELS = 3;
/** Shared looks needed before a model counts as a similar look. */
export const SIMILAR_LOOKS = 2;

/** How many models each spot rotates among. */
export const POOL = 10;
/** A model listed longer ago than this isn't called "New", even among the newest. */
export const NEW_DAYS = 30;

export type MoreReason = "Similar look" | "Trending" | "New";

/** One suggested model: just what her card shows. */
export interface MoreModel {
  id: string;
  slug: string | null;
  name: string;
  tagline: string;
  priceCents: number;
  image: string | null;
  /** Why she's here, only when it's true of her; null for a model filling the row. */
  reason: MoreReason | null;
}

export function sharedLooks(a: Looks, b: Looks): number {
  return LOOK_KEYS.filter((k) => a[k] && b[k] && a[k]!.toLowerCase() === b[k]!.toLowerCase()).length;
}

type Candidate = Pick<PublicListing, "id" | "looks" | "publishedAt" | "state" | "holdActive">;

/** A steady number for a piece of text (FNV-1a), so everyone sees the same pick on the same page all day. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Mix the last characters through, or ids that differ only at the end would keep the same order every day.
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function pickMoreModels<T extends Candidate>(
  current: Candidate,
  all: T[],
  stats: Record<string, Pick<ListingStat, "rank">>,
  { max = MORE_MODELS, now = Date.now() }: { max?: number; now?: number } = {},
): { listing: T; reason: MoreReason | null }[] {
  const time = (l: Candidate) => (l.publishedAt ? new Date(l.publishedAt).getTime() : 0);
  const rank = (l: Candidate) => stats[l.id]?.rank ?? Infinity;
  const byNewest = (a: Candidate, b: Candidate) => time(b) - time(a);
  // Infinity - Infinity is NaN, so unranked models are compared by date instead.
  const byRank = (a: Candidate, b: Candidate) => (rank(a) === rank(b) ? byNewest(a, b) : rank(a) - rank(b));

  const forSale = all.filter((l) => l.state === "available" && !l.holdActive);
  const left = forSale.filter((l) => l.id !== current.id).sort(byRank);
  const pool = Math.min(POOL, Math.ceil(forSale.length / 2));
  const day = new Date(now).toISOString().slice(0, 10);
  const today = (l: Candidate) => hash(`${day}|${current.id}|${l.id}`);

  const picks: { listing: T; reason: MoreReason | null }[] = [];
  const take = (l: T, reason: MoreReason | null) => {
    if (picks.length >= max) return;
    left.splice(left.indexOf(l), 1);
    picks.push({ listing: l, reason });
  };
  /** Today's pick from a spot's group, leaving out anyone already shown. */
  const spot = (group: T[], reason: (l: T) => MoreReason | null) => {
    const l = group.filter((x) => left.includes(x)).sort((a, b) => today(a) - today(b))[0];
    if (l) take(l, reason(l));
  };

  const alike = (l: T) => sharedLooks(current.looks, l.looks);
  // left is in rank order and sort is stable, so a tie on looks goes to the better ranked.
  spot(left.filter((l) => alike(l) >= SIMILAR_LOOKS).sort((a, b) => alike(b) - alike(a)).slice(0, POOL), () => "Similar look");
  spot(left.filter((l) => rank(l) <= pool), () => "Trending");
  spot([...forSale].sort(byNewest).slice(0, pool), (l) => (now - time(l) <= NEW_DAYS * 86_400_000 ? "New" : null));
  while (left.length && picks.length < max) take(left[0], null);
  return picks;
}

/* ---------- Where her looks go: beside her poster name, or in a row under her bio ---------- */

// Rough width of a letter in the poster font, as a share of the font size (measured: LINDHOLM 0.41, MONTGOMERY 0.445).
const letter = (c: string) => (/[i'.\s-]/i.test(c) ? 0.26 : /[mw]/i.test(c) ? 0.6 : 0.43);

/**
 * How wide her name's longest line is, in poster letters: the first name is one line and the rest another; a one-word
 * name is one line. Worked out from the letters, so the server draws the right layout and nothing jumps on load.
 */
export function posterWidth(name: string): number {
  const n = name.trim().replace(/\s+/g, " ");
  const i = n.indexOf(" ");
  const lines = i < 0 ? [n] : [n.slice(0, i), n.slice(i + 1)];
  return Math.max(...lines.map((l) => [...l].reduce((w, c) => w + letter(c), 0)));
}

/**
 * The smallest screen on which her looks fit beside her name (7.5rem type, looks and gap about 178px): the column is
 * about 668px wide on 2xl screens and 537px on xl ones. "never" keeps them in the row under her bio.
 */
export function looksBeside(name: string): "xl" | "2xl" | "never" {
  const px = posterWidth(name) * 120 + 190;
  return px <= 537 ? "xl" : px <= 668 ? "2xl" : "never";
}
