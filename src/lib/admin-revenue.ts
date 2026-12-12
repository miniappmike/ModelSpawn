/**
 * Money received, for Admin → Orders. "Verified" means a payment provider confirmed it (Telegram Stars, NOWPayments
 * crypto, or USDC on Base checked on-chain); orders marked paid by hand are counted separately. Pure functions, so they can be tested.
 */
import { DEFAULT_TZ, nextZoneMonth, zoneDay, zoneMonthStart, zoneStartAgo } from "@/lib/zone";

/** What Telegram pays out per Star (approximately; Stars reach you as TON through Fragment). */
export const STAR_PAYOUT_USD = 0.013;

export const REVENUE_RANGES = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "14d", label: "14 days", days: 14 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "6m", label: "6 months", days: 182 },
  { id: "all", label: "All time", days: null },
] as const;
export type RevenueRange = (typeof REVENUE_RANGES)[number]["id"];
export const parseRange = (v: unknown): RevenueRange => (REVENUE_RANGES.some((r) => r.id === v) ? (v as RevenueRange) : "30d");

export interface PaidOrder {
  paid_at: string;
  provider: string | null;
  amount_cents: number;
  amount_stars: number | null;
}

export interface RevenueBucket {
  /** The bucket's first day (YYYY-MM-DD). */
  start: string;
  label: string;
  /** NOWPayments (any coin). */
  crypto: number;
  /** USDC on Base (Base Pay). */
  base: number;
  telegram: number;
}

export interface Revenue {
  range: RevenueRange;
  /** Verified total in US dollars: crypto and Base at their price, Telegram at the Stars payout. */
  total: number;
  /** NOWPayments (any coin). */
  crypto: number;
  /** USDC on Base (Base Pay). */
  base: number;
  telegram: number;
  telegramStars: number;
  /** Paid by hand (Admin → Mark paid), not counted in the total. */
  manual: number;
  orders: number;
  buckets: RevenueBucket[];
  unit: "day" | "week" | "month";
}


/** Providers whose payments were confirmed by the provider itself (not marked paid by hand). */
const VERIFIED = new Set(["nowpayments", "base", "telegram"]);

/** When the range begins, or null for all time. */
export function rangeStart(range: RevenueRange, now = Date.now(), tz = DEFAULT_TZ): Date | null {
  const days = REVENUE_RANGES.find((r) => r.id === range)?.days ?? null;
  return days === null ? null : new Date(zoneStartAgo(now, days - 1, tz));
}

/** Totals and bar-chart buckets (days up to 30 days, weeks for 6 months, months for all time). */
export function summarizeRevenue(orders: PaidOrder[], range: RevenueRange, now = Date.now(), tz = DEFAULT_TZ): Revenue {
  // Base Pay (USDC, checked on Base before delivery) is its own slice, apart from NOWPayments crypto.
  const verified = orders.filter((o) => VERIFIED.has(o.provider ?? ""));
  const value = (o: PaidOrder) => (o.provider === "telegram" ? (o.amount_stars ?? 0) * STAR_PAYOUT_USD : o.amount_cents / 100);
  const sum = (p: string) => verified.filter((o) => o.provider === p).reduce((n, o) => n + value(o), 0);
  const crypto = sum("nowpayments");
  const base = sum("base");
  const telegram = sum("telegram");
  const telegramStars = verified.filter((o) => o.provider === "telegram").reduce((n, o) => n + (o.amount_stars ?? 0), 0);
  const manual = orders.filter((o) => !VERIFIED.has(o.provider ?? "")).reduce((n, o) => n + o.amount_cents / 100, 0);

  const unit: Revenue["unit"] = range === "6m" ? "week" : range === "all" ? "month" : "day";
  const starts: number[] = [];
  if (unit === "day") {
    const n = REVENUE_RANGES.find((r) => r.id === range)?.days ?? 30;
    for (let i = n - 1; i >= 0; i--) starts.push(zoneStartAgo(now, i, tz));
  } else if (unit === "week") {
    for (let i = 25; i >= 0; i--) starts.push(zoneStartAgo(now, i * 7 + 6, tz));
  } else {
    const first = verified.length ? Math.min(...verified.map((o) => Date.parse(o.paid_at))) : now;
    // At least 6 months on screen, so a new site's chart isn't one fat bar. Months start at midnight in the viewer's zone.
    const [fy, fm] = zoneDay(first, tz).split("-").map(Number);
    const [ny, nm] = zoneDay(now, tz).split("-").map(Number);
    const monthsBack = Math.max(5, (ny * 12 + nm) - (fy * 12 + fm));
    for (let m = zoneMonthStart(now, monthsBack, tz); m <= now; m = nextZoneMonth(m, tz)) starts.push(m);
  }
  const label = (t: number) => {
    const d = new Date(t);
    return unit === "month"
      ? d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: tz })
      : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz });
  };
  const buckets: RevenueBucket[] = starts.map((t) => ({ start: zoneDay(t + 12 * 3_600_000, tz), label: label(t), crypto: 0, base: 0, telegram: 0 }));
  for (const o of verified) {
    const t = Date.parse(o.paid_at);
    let i = -1;
    for (let k = starts.length - 1; k >= 0; k--) {
      if (t >= starts[k]) {
        i = k;
        break;
      }
    }
    if (i < 0) continue;
    if (o.provider === "telegram") buckets[i].telegram += value(o);
    else if (o.provider === "base") buckets[i].base += value(o);
    else buckets[i].crypto += value(o);
  }
  return { range, total: crypto + base + telegram, crypto, base, telegram, telegramStars, manual, orders: verified.length, buckets, unit };
}
