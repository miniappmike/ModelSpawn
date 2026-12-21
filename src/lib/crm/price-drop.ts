// Price drops: what a listing cost before its price went down, and the wording of the Price Drop email.
// Pure: used by the server when a price is saved and when emails are sent, and by Admin's preview.

import { priceLabel } from "@/lib/crm/flyer";

const DAY = 86_400_000;
/** Drops this close together count as one: lowering $149 → $129 → $99 in a week still shows "was $149". */
const DROP_WINDOW = 30 * DAY;

export interface DropState {
  fromCents: number | null;
  droppedAt: string | null;
}

/**
 * The listing's price-drop record after its price changes from oldCents to newCents. Lowering the price starts (or
 * continues) a drop from the price people last saw; raising it back to that price, or past it, ends the drop.
 */
export function nextDrop(prev: DropState, oldCents: number, newCents: number, now = Date.now()): DropState {
  const live = prev.fromCents !== null && !!prev.droppedAt && now - Date.parse(prev.droppedAt) < DROP_WINDOW && prev.fromCents > oldCents;
  if (newCents < oldCents) return { fromCents: live ? prev.fromCents : oldCents, droppedAt: new Date(now).toISOString() };
  if (prev.fromCents !== null && newCents < prev.fromCents) return prev;
  return { fromCents: null, droppedAt: null };
}

/** True when the listing is cheaper now than before its drop. */
export const isDropped = (fromCents: number | null | undefined, priceCents: number) => typeof fromCents === "number" && fromCents > priceCents;

/** 34 for $149 → $99. At least 1. */
export const dropPercent = (fromCents: number, toCents: number) => Math.max(1, Math.round((1 - toCents / fromCents) * 100));

/** The subject every Price Drop email gets. */
export const priceDropSubject = (name: string, toCents: number) => `${name} just dropped to ${priceLabel(toCents)} | ModelSpawn`;

/** "today", "yesterday" or "on Dec 18", for the day (YYYY-MM-DD, UTC) someone last viewed her. */
export function viewedWhen(day: string, now = Date.now()): string {
  const d = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(d)) return "";
  const today = Date.parse(new Date(now).toISOString().slice(0, 10) + "T00:00:00Z");
  const days = Math.round((today - d) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `on ${new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

/**
 * The line under the flyer. Someone who viewed her is told when; anyone else just hears the news.
 * firstName is "there" when we can't tell their name.
 */
export function priceDropLine(input: { name: string; fromCents: number; toCents: number; firstName: string; viewedDay: string | null; now?: number }): string {
  const when = input.viewedDay ? viewedWhen(input.viewedDay, input.now) : "";
  const was = priceLabel(input.fromCents);
  const now = priceLabel(input.toCents);
  const open = when ? `Hey ${input.firstName}, you checked out ${input.name} ${when}. Her price just dropped from ${was} to ${now}.` : `Hey ${input.firstName}, ${input.name}'s price just dropped from ${was} to ${now}.`;
  return `${open} She's one of one: when she's sold, she's gone.`;
}
