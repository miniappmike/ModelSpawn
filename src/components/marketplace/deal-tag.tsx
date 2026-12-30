"use client";

import { useId, useState } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { centsToDollars, VERIFIED_MODEL_BENCHMARK, verifiedDealPercent } from "@/lib/marketplace/listing-input";

/** Compact, sourced customer-facing comparison with a keyboard/touch-accessible disclosure. */
export function DealTag({ priceCents, className }: { priceCents: number; className?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const percent = verifiedDealPercent(priceCents);
  if (percent === null) return null;
  return (
    <span className={cn("inline-flex max-w-full flex-col items-center", open && "basis-full", className)}>
      <button
        type="button"
        aria-label={`-${percent}% vs. select models. Comparison details`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
        className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-brand-500/50 bg-brand-500/[0.08] py-[3px] pl-[3px] pr-2 text-xs font-medium whitespace-nowrap text-neutral-300">
          <span className="rounded-[5px] bg-brand-500 px-1.5 pt-[3px] pb-px font-poster text-[15px] leading-none tracking-wide text-white">-{percent}%</span>
          vs. select models
          <Info aria-hidden="true" className="size-3.5" />
        </span>
      </button>
      <span id={id} hidden={!open} className="w-full max-w-sm rounded-xl border border-neutral-700 bg-neutral-900 p-3 text-left text-xs leading-relaxed whitespace-normal text-neutral-200 shadow-xl">
        <span className="block font-semibold text-white">${centsToDollars(priceCents)} vs. ${centsToDollars(VERIFIED_MODEL_BENCHMARK.priceCents)}</span>
        One-time 1-of-1 model offer, checked {VERIFIED_MODEL_BENCHMARK.checkedOn}. Percentage rounded to the nearest whole number. Packages differ; not a market average.
        {" "}<a href={VERIFIED_MODEL_BENCHMARK.source} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand-300 underline">Source: Famebase pricing</a>
      </span>
    </span>
  );
}
