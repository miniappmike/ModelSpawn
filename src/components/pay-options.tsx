"use client";

import { CryptoIcon, PlaneIcon } from "@/components/pay-buttons";
import type { PayMethod } from "@/lib/payments/methods";
import { cn } from "@/lib/utils";

/** A way to pay that can be listed. "card" has no provider yet: it shows as "Soon" until one is connected. */
export type PayOptionId = PayMethod | "card";

export interface PayOption {
  id: PayOptionId;
  title: string;
  /** One short line under the title. */
  detail: string;
  /** The price in this method's own money ("⭐ 2,250" or "$29"). */
  price: string;
  /** Highlighted at the top with a badge. */
  recommended?: boolean;
  /** Listed but not usable yet. */
  soon?: boolean;
}

/** A card, for the card row. */
export function CardIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("h-4 w-4 fill-none stroke-current", className)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
      <path d="M2.5 10h19M6.5 15h4" />
    </svg>
  );
}

/** Each method's icon tile. */
const TILE: Record<PayOptionId, { className: string; icon: React.ReactNode }> = {
  telegram: { className: "bg-gradient-to-br from-[#37aee2] to-[#1e96c8] text-white", icon: <PlaneIcon className="h-[18px] w-[18px]" /> },
  crypto: { className: "border border-[#5a4318] bg-[#2a2112] text-[#f7b23b]", icon: <CryptoIcon className="h-[18px] w-[18px]" /> },
  card: { className: "border border-neutral-700 bg-neutral-800 text-neutral-300", icon: <CardIcon className="h-[18px] w-[18px]" /> },
};

/**
 * The ways to pay, in the order they're listed. To add a method (or take one away), add or remove its entry here and
 * its tile above; the Buy menus pick it up. `recommended` goes on the one to suggest first.
 */
export function payOptions({ priceCents, stars }: { priceCents: number; stars: number }): PayOption[] {
  const usd = `$${(priceCents / 100).toLocaleString("en-US", { minimumFractionDigits: priceCents % 100 ? 2 : 0 })}`;
  return [
    { id: "telegram", title: "Telegram Stars", detail: "Card, Apple Pay or Google Pay in Telegram", price: `⭐ ${stars.toLocaleString()}`, recommended: true },
    { id: "crypto", title: "Crypto", detail: "USDC, BTC, ETH and 100+ coins", price: usd },
    { id: "card", title: "Pay by card", detail: "Visa, Mastercard and more", price: usd, soon: true },
  ];
}

/** The list of ways to pay: one row each, the recommended one highlighted, "Soon" ones shown but not clickable. */
export function PayOptionList({
  options,
  busy,
  onPick,
}: {
  options: PayOption[];
  /** The method whose payment is opening. */
  busy: PayOptionId | null;
  onPick: (id: PayMethod) => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {options.map((o) => {
        const tile = TILE[o.id];
        return (
          <li key={o.id}>
            <button
              type="button"
              disabled={o.soon || busy !== null}
              aria-disabled={o.soon || undefined}
              onClick={() => o.id !== "card" && onPick(o.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition",
                o.recommended ? "border-brand-500/60 bg-gradient-to-r from-brand-500/15 to-transparent hover:border-brand-400" : "border-transparent hover:border-neutral-700 hover:bg-neutral-800/50",
                o.soon && "cursor-not-allowed opacity-45 hover:border-transparent hover:bg-transparent",
                busy !== null && !o.soon && busy !== o.id && "opacity-60",
              )}
            >
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", tile.className)}>{tile.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] font-bold text-neutral-50">
                  {busy === o.id ? "Opening..." : o.title}
                  {o.recommended && <span className="rounded-full bg-brand-500 px-1.5 py-px text-[10px] font-extrabold uppercase tracking-wide text-white">Recommended</span>}
                  {o.soon && <span className="rounded-full bg-neutral-800 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-neutral-400 ring-1 ring-neutral-700">Soon</span>}
                </span>
                <span className="mt-0.5 block text-xs text-neutral-400">{o.detail}</span>
              </span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-neutral-100">{o.price}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
