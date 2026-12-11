import { CREDIT_PACKS, PRO } from "@/lib/plans";
import { featureLabel, jobLabel, platformLabel } from "@/lib/ledger-types";

// Pure helpers and types for receipts (the Payment confirmed pop-up) and the Ledger's Activity feed. Safe in the browser.

/** A paid token pack or Pro order, as the Payment confirmed pop-up shows it. */
export interface Receipt {
  id: string;
  kind: "pro" | "pack";
  credits: number;
  /** Tokens in `credits` that are a bonus: the pack's extra over the smallest pack's rate, or Pro's first-month extra. */
  bonus: number;
  amountCents: number;
  amountStars: number | null;
  provider: string | null;
  paidAt: string;
}

export interface ReceiptsResult {
  receipts: Receipt[];
  /** Tokens the person has now (null before credits are set up). */
  balance: number | null;
  /** When their Pro ends (ISO), if they have Pro. */
  proUntil: string | null;
}

/** "MS-1A2B3C4D": a short order number people can quote to support. */
export const orderCode = (id: string) => `MS-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

/** Bonus tokens in an order. */
export function bonusOf(kind: "pro" | "pack" | "persona", credits: number, amountCents: number, firstMonthBonus: boolean): number {
  if (kind === "pro") return firstMonthBonus ? Math.max(0, credits - PRO.monthlyCredits) : 0;
  if (kind !== "pack") return 0;
  const base = CREDIT_PACKS[0];
  return Math.max(0, credits - Math.round((amountCents * base.credits) / base.priceCents));
}

/** How it was paid, in a few words: "USDC on Base", "750 Stars · Telegram". */
export function methodLabel(provider: string | null, stars?: number | null): string {
  if (provider === "base") return "USDC on Base";
  if (provider === "telegram") return stars ? `${stars.toLocaleString("en-US")} Stars · Telegram` : "Telegram Stars";
  if (provider === "nowpayments") return "Crypto";
  if (provider === "manual") return "Added by ModelSpawn";
  return provider ?? "—";
}

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Receipts to show: not seen yet, newest first. */
export function unseenReceipts(receipts: Receipt[], seen: readonly string[]): Receipt[] {
  return receipts.filter((r) => !seen.includes(r.id)).sort((a, b) => b.paidAt.localeCompare(a.paidAt));
}

// ---- The Ledger's Activity feed: purchases, tokens and API calls in one list ----

export type ActivityKind = "purchase" | "tokens" | "api";

export type ActivityItem =
  | {
      kind: "purchase";
      id: string;
      at: string;
      order: "pro" | "pack" | "persona";
      /** A persona's name. */
      name: string | null;
      credits: number;
      bonus: number;
      amountCents: number;
      amountStars: number | null;
      provider: string | null;
      renewal: boolean;
    }
  | { kind: "tokens"; id: string; at: string; change: number; reason: string; refunded: boolean }
  | {
      kind: "api";
      id: string;
      at: string;
      platform: string;
      job: string;
      feature: string;
      model: string | null;
      covered: boolean;
      failed: boolean;
      costUsd: number;
      costKnown: boolean;
    };

/** Newest first; a page is the newest `limit` of everything older than the cursor. */
export function mergeActivity(lists: ActivityItem[][], limit: number): { items: ActivityItem[]; hasMore: boolean } {
  const all = lists.flat().sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  return { items: all.slice(0, limit), hasMore: all.length > limit };
}

/**
 * What a token change was for. Grants come in as "lot:<source>[:<note>]" (signup, admin, pro, topup); spends as their
 * stored reason ("image:inject", "prompt", "profile", "admin: note").
 */
export function tokenReason(reason: string): string {
  if (reason.startsWith("lot:")) {
    const [, source, ...note] = reason.split(":");
    if (source === "signup") return "Welcome tokens";
    if (source === "pro") return "Pro monthly tokens";
    if (source === "topup") return "Token top-up";
    return note.join(":").trim() || "Added by ModelSpawn";
  }
  if (reason === "admin" || reason.startsWith("admin:")) return "Removed by ModelSpawn";
  if (reason.startsWith("image:")) return `Image · ${featureLabel(reason)}`;
  if (reason === "prompt") return "Prompt writing";
  if (reason === "profile") return "Build profile";
  return featureLabel(reason);
}

/** "Text · Build profile" for an API call. */
export const apiWhat = (job: string, feature: string) => `${jobLabel(job)} · ${featureLabel(feature)}`;
export { platformLabel };
