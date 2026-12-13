"use client";

import { useRouter } from "next/navigation";
import { CheckoutButton } from "@/components/checkout-button";
import { MethodIcons, payOptions } from "@/components/pay-options";
import { bonusPercent, dollars, perCredit, type CreditPack } from "@/lib/plans";
import { basePayEnabled } from "@/lib/payments/base-config";
import { TokenIcon } from "@/components/token-icon";
import { cn } from "@/lib/utils";
import type { PayMethods } from "@/lib/payments/methods";

/**
 * The four token packs, each with one Buy button that opens the ways to pay (USDC on Base, Telegram Stars, other
 * crypto, "Pay by card · Soon"): a dialog on wider screens (the cards are narrow), a bottom sheet on phones. One row of
 * method icons under the grid shows the ways to pay without opening anything.
 */
export function BuyPacks({ packs }: { packs: CreditPack[]; methods?: PayMethods }) {
  const router = useRouter();
  const icons = payOptions({ priceCents: packs[0]?.priceCents ?? 0, stars: packs[0]?.stars ?? 0, base: basePayEnabled() });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {packs.map((p) => {
          const extra = bonusPercent(p);
          const featured = p.tag === "Most popular";
          const price = dollars(p.priceCents);
          return (
            <div
              key={p.id}
              className={cn(
                "relative flex flex-col gap-3 rounded-2xl border p-4 transition-colors",
                featured ? "border-[#f92776]/70 bg-gradient-to-b from-[#2a0b18] to-neutral-950 shadow-[0_20px_50px_-25px_rgb(249_39_118/0.7)]" : "border-neutral-800 bg-neutral-900/70 hover:border-neutral-700",
              )}
            >
              {p.tag && (
                <span className={cn("absolute -top-2.5 left-4 rounded-full px-2 py-0.5 text-[11px] font-bold", featured ? "bg-[#f92776] text-white" : "bg-neutral-800 text-neutral-300 ring-1 ring-neutral-700")}>{p.tag}</span>
              )}
              <div className="flex items-center gap-2">
                <TokenIcon className="h-6 w-6" />
                <span className="font-display text-2xl font-bold tabular-nums text-neutral-50">{p.credits.toLocaleString()}</span>
              </div>
              <div className="text-xs text-neutral-400">
                {perCredit(p)} per token
                {extra > 0 && <span className="ml-1.5 font-semibold text-emerald-300">+{extra}% more</span>}
              </div>
              <CheckoutButton
                input={{ kind: "pack", packId: p.id }}
                priceCents={p.priceCents}
                stars={p.stars}
                title={`Buy ${p.credits.toLocaleString()} tokens`}
                subtitle={`${price} · tokens you buy never expire`}
                label={<>Buy · {price}</>}
                ariaLabel={`Buy ${p.credits.toLocaleString()} tokens for ${price}`}
                look={featured ? "pill" : "soft"}
                inline={false}
                success={{ title: "Tokens added", body: `${p.credits.toLocaleString()} tokens are in your balance. They never expire.` }}
                onPaid={() => router.refresh()}
                className="mt-auto"
                buttonClassName="!h-11 !text-sm"
              />
            </div>
          );
        })}
      </div>
      <MethodIcons options={icons} className="justify-start" />
    </div>
  );
}
