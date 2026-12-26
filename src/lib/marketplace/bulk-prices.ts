import { compareFor, MAX_PRICE_CENTS, MIN_PRICE_CENTS } from "./listing-input";

/**
 * The math behind the marketplace "Edit prices" pop-up: what a bulk change does to one model's price or compare price.
 * Plain functions so they are easy to test; the pop-up runs them in the browser and the server checks the results.
 */

export const PRICE_MODES = [
  { key: "set", label: "Set to", unit: "$" },
  { key: "up_pct", label: "Raise by %", unit: "%" },
  { key: "down_pct", label: "Lower by %", unit: "%" },
  { key: "up_usd", label: "Raise by $", unit: "$" },
  { key: "down_usd", label: "Lower by $", unit: "$" },
  { key: "end99", label: "End in .99", unit: null },
] as const;
export type PriceMode = (typeof PRICE_MODES)[number]["key"];

export const COMPARE_MODES = [
  { key: "set", label: "Set to", unit: "$" },
  { key: "up_pct", label: "Raise by %", unit: "%" },
  { key: "down_pct", label: "Lower by %", unit: "%" },
  { key: "above_price", label: "% above her price", unit: "%" },
  { key: "default", label: "Use default", unit: null },
] as const;
export type CompareMode = (typeof COMPARE_MODES)[number]["key"];

/** Reads the amount typed beside a mode: dollars ("29", "$29.50") or a percent ("20", "20%"). null when unreadable. */
export function readAmount(text: string): number | null {
  const t = text.trim().replace(/^\$/, "").replace(/%$/, "").replace(/,/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const inRange = (cents: number) => cents >= MIN_PRICE_CENTS && cents <= MAX_PRICE_CENTS;

/**
 * Her new price in cents, or null when the change can't be made (nothing typed, or the result would be outside $0.50 to
 * $100,000). "End in .99" goes down to the nearest .99 ($49.99 stays, $119.20 becomes $118.99).
 */
export function applyPriceMode(cents: number, mode: PriceMode, amount: number | null): number | null {
  let out: number;
  if (mode === "end99") {
    out = cents % 100 === 99 ? cents : Math.floor(cents / 100) * 100 - 1;
  } else {
    if (amount === null || amount < 0) return null;
    if (mode === "set") out = Math.round(amount * 100);
    else if (mode === "up_pct") out = Math.round(cents * (1 + amount / 100));
    else if (mode === "down_pct") out = amount >= 100 ? 0 : Math.round(cents * (1 - amount / 100));
    else if (mode === "up_usd") out = cents + Math.round(amount * 100);
    else out = cents - Math.round(amount * 100);
  }
  return inRange(out) ? out : null;
}

/**
 * Her new stored compare price: cents, or null for "use the default" ($197). `stored` is what she has now (null = the
 * default) and `priceCents` her price after any price change in the same go. undefined when the change can't be made.
 */
export function applyCompareMode(stored: number | null, priceCents: number, mode: CompareMode, amount: number | null): number | null | undefined {
  if (mode === "default") return null;
  if (amount === null || amount < 0) return undefined;
  const now = compareFor(stored);
  let out: number;
  if (mode === "set") out = Math.round(amount * 100);
  else if (mode === "up_pct") out = Math.round(now * (1 + amount / 100));
  else if (mode === "down_pct") out = amount >= 100 ? 0 : Math.round(now * (1 - amount / 100));
  else out = Math.round(priceCents * (1 + amount / 100));
  return inRange(out) ? out : undefined;
}

/** The most views or likes a listing can be set to show. */
export const MAX_COUNT = 100_000_000;

/** Reads a typed views or likes count: a whole number from 0 to MAX_COUNT (commas allowed), else null. */
export function readCount(text: string): number | null {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_COUNT ? n : null;
}

/**
 * One model's change, as sent to the server. A field left out is unchanged; compareCents null means "use the default".
 * views and likes are the totals her page should show (real ones keep adding on top); they are sent together.
 */
export interface PriceChange {
  id: string;
  priceCents?: number;
  compareCents?: number | null;
  views?: number;
  likes?: number;
}
