"use client";

import { useId, useState } from "react";
import { Info } from "lucide-react";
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
  /** Short labels beside the title ("Fastest", "No fees"). */
  badges?: string[];
  /** What it needs and costs, shown from the (i) button. */
  tip: string;
  /** Highlighted as the one to pick. */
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

/** Base's mark: a rounded square. */
export function BaseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("h-4 w-4 fill-current", className)}>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
    </svg>
  );
}

/** Each method's icon tile. */
const TILE: Record<PayOptionId, { className: string; icon: React.ReactNode }> = {
  base: { className: "bg-[#0000ff] text-white shadow-[0_6px_16px_-6px_rgb(40_60_255/0.9)]", icon: <BaseIcon className="h-[15px] w-[15px]" /> },
  telegram: { className: "bg-gradient-to-br from-[#37aee2] to-[#1e96c8] text-white", icon: <PlaneIcon className="h-[18px] w-[18px]" /> },
  crypto: { className: "border border-[#5a4318] bg-[#2a2112] text-[#f7b23b]", icon: <CryptoIcon className="h-[18px] w-[18px]" /> },
  card: { className: "border border-neutral-700 bg-neutral-800 text-neutral-300", icon: <CardIcon className="h-[18px] w-[18px]" /> },
};

/**
 * The ways to pay, in the order they're listed. To add a method (or take one away), add or remove its entry here and
 * its tile above; the Buy menus pick it up. The first usable method is the recommended one (highlighted).
 * `base`: whether Base Pay is set up (its wallet address is in the environment); its row is left out until it is.
 * `pro`: Pro's wording (Telegram renews monthly; Base and crypto are 30-day passes renewed by hand).
 */
export function payOptions({ priceCents, stars, base, pro = false }: { priceCents: number; stars: number; base: boolean; pro?: boolean }): PayOption[] {
  const usd = `$${(priceCents / 100).toLocaleString("en-US", { minimumFractionDigits: priceCents % 100 ? 2 : 0 })}`;
  const list: PayOption[] = [
    ...(base
      ? [
          {
            id: "base" as const,
            title: "USDC on Base",
            detail: pro ? "One tap · 30 days, renew when you like" : "One tap from a Base or Coinbase account",
            price: usd,
            badges: ["Fastest", "No fees"],
            tip: "Pays in a Base popup, right here: sign in with a passkey (or make a free Base account) and confirm. Uses USDC, a digital dollar, from your Base or Coinbase account. No fees or gas for you, and it's yours in seconds.",
          },
        ]
      : []),
    {
      id: "telegram",
      title: "Telegram Stars",
      detail: pro ? "Card, Apple Pay or Google Pay · renews monthly" : "Card, Apple Pay or Google Pay in Telegram",
      price: `⭐ ${stars.toLocaleString()}${pro ? "/mo" : ""}`,
      badges: ["Apple Pay"],
      tip: "Opens Telegram (the app or web.telegram.org) to pay in Stars. Buy Stars there with a card, Apple Pay or Google Pay; Telegram's Star prices include its own fee.",
    },
    {
      id: "crypto",
      title: "Other crypto",
      detail: pro ? "100+ coins · 30 days, renew when you like" : "BTC, ETH, SOL, USDC and 100+ coins",
      price: usd,
      tip: "Opens a NOWPayments page in a new tab. Pick a coin and send it from any wallet or exchange. Your wallet's network fee applies, and it takes a few minutes to confirm.",
    },
    {
      id: "card",
      title: "Pay by card",
      detail: "Visa, Mastercard and more, no wallet needed",
      price: usd,
      soon: true,
      tip: "Coming soon: pay with a debit or credit card, without a crypto wallet or Telegram.",
    },
  ];
  const first = list.find((o) => !o.soon);
  if (first) first.recommended = true;
  return list;
}

/** A small row of the methods' icons (under a Buy button), so buyers see the ways to pay before opening it. */
export function MethodIcons({ options, className }: { options: PayOption[]; className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-1.5 text-[11px] text-neutral-500", className)}>
      {options.map((o) => (
        <span key={o.id} title={o.soon ? `${o.title} (soon)` : o.title} className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] [&_svg]:h-3 [&_svg]:w-3", TILE[o.id].className, o.soon && "opacity-45")}>
          {TILE[o.id].icon}
        </span>
      ))}
      <span className="ml-1 truncate">{options.map((o) => SHORT[o.id]).join(" · ")}</span>
    </div>
  );
}

const SHORT: Record<PayOptionId, string> = { base: "USDC", telegram: "Stars", crypto: "crypto", card: "card soon" };

/** An (i) that shows a short note on hover, focus or tap. */
function InfoTip({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative flex shrink-0" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute bottom-full right-0 z-50 mb-1.5 w-64 animate-pop-in rounded-xl border border-neutral-700 bg-neutral-950 px-3 py-2 text-left text-xs font-normal leading-relaxed text-neutral-200 shadow-[0_16px_40px_-10px_rgb(0_0_0/0.9)]"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** The list of ways to pay: one row each, the recommended one highlighted, "Soon" ones shown but not clickable. */
export function PayOptionList({
  options,
  busy,
  onPick,
}: {
  options: PayOption[];
  /** The method whose payment is opening, and what to say meanwhile. */
  busy: { id: PayOptionId; text: string } | null;
  onPick: (id: PayMethod) => void;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {options.map((o) => {
        const tile = TILE[o.id];
        const isBusy = busy?.id === o.id;
        return (
          <li
            key={o.id}
            className={cn(
              "flex items-center gap-1 rounded-xl border pr-1.5 transition",
              !o.recommended
                ? "border-transparent hover:border-neutral-700 hover:bg-neutral-800/50"
                : o.id === "base"
                  ? "border-[#3b4bff]/70 bg-gradient-to-r from-[#1a22a0]/45 to-[#111428]/40 hover:border-[#5a68ff]"
                  : "border-brand-500/60 bg-gradient-to-r from-brand-500/15 to-transparent hover:border-brand-400",
              o.soon && "hover:border-transparent hover:bg-transparent",
              busy && !isBusy && "opacity-60",
            )}
          >
            <button
              type="button"
              disabled={o.soon || !!busy}
              onClick={() => o.id !== "card" && onPick(o.id)}
              className={cn("flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left disabled:cursor-default", o.soon && "cursor-not-allowed opacity-45")}
            >
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", tile.className)}>{tile.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-bold text-neutral-50">
                  <span className="mr-0.5">{isBusy ? busy.text : o.title}</span>
                  {!isBusy &&
                    o.badges?.map((b, i) => (
                      <span
                        key={b}
                        className={cn(
                          "rounded-full px-1.5 py-px text-[10px] font-extrabold uppercase tracking-wide",
                          o.recommended && i === 0 ? (o.id === "base" ? "bg-[#3b4bff] text-white" : "bg-brand-500 text-white") : "bg-neutral-800 text-neutral-300 ring-1 ring-neutral-700",
                        )}
                      >
                        {b}
                      </span>
                    ))}
                  {o.soon && <span className="rounded-full bg-neutral-800 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-neutral-400 ring-1 ring-neutral-700">Soon</span>}
                </span>
                <span className="mt-0.5 block text-xs text-neutral-400">{o.detail}</span>
              </span>
              <span className="shrink-0 text-sm font-bold tabular-nums text-neutral-100">{o.price}</span>
            </button>
            <InfoTip text={o.tip} label={o.title} />
          </li>
        );
      })}
    </ul>
  );
}
