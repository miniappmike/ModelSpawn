"use client";

import { cn } from "@/lib/utils";
import { Odometer } from "@/components/marketplace/odometer";

export interface Stat {
  label: string;
  /** A number rolls in; text is shown as it is. */
  value: number | string;
  prefix?: string;
  unit?: string;
  /** A short plain-English line under the number. */
  caption?: string;
}

// Each card has its own height and tint, so the row looks staggered rather than like a table.
const LOOKS = [
  { h: "sm:h-44", tone: "bg-gradient-to-b from-brand-500 to-brand-700 text-white" },
  { h: "sm:h-52", tone: "bg-neutral-100 text-neutral-950" },
  { h: "sm:h-40", tone: "bg-neutral-800 text-neutral-50 ring-1 ring-white/10" },
  { h: "sm:h-48", tone: "bg-gradient-to-b from-iris-500 to-iris-600 text-white" },
];

/** Long numbers get a smaller size so four cards fit side by side. */
const size = (v: number | string) => {
  const n = String(v).length;
  return n <= 2 ? "text-[1.65rem] sm:text-[4rem]" : n === 3 ? "text-[1.5rem] sm:text-[3.2rem]" : n === 4 ? "text-[1.25rem] sm:text-[2.35rem]" : n <= 6 ? "text-[1.05rem] sm:text-[1.85rem]" : "text-[0.85rem] sm:text-[1.85rem]";
};

/** Four compact mobile stats; staggered tall cards on wider screens. */
export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <ul className="grid grid-cols-4 gap-1.5 py-1 sm:flex sm:items-end sm:gap-3 sm:py-2" aria-label="Quick facts">
      {stats.map((s, i) => {
        const look = LOOKS[i % LOOKS.length];
        return (
          <li key={s.label} className={cn("flex h-[76px] min-w-0 flex-col justify-between rounded-xl px-2 py-2.5 shadow-xl sm:w-auto sm:flex-1 sm:shrink sm:rounded-[1.6rem] sm:p-4", look.h, look.tone)}>
            <span className="text-[10px] font-semibold tracking-wide uppercase opacity-80 sm:text-xs">{s.label}</span>
            <span className="flex min-w-0 flex-col gap-0.5 sm:gap-1">
            <span className="flex flex-wrap items-baseline gap-x-0.5 font-poster sm:gap-x-1">
              {s.prefix && <span className="text-lg leading-none opacity-80 sm:text-3xl">{s.prefix}</span>}
              <span className={cn("leading-[0.85]", size(s.value))}>{typeof s.value === "number" ? <Odometer value={s.value} /> : s.value}</span>
              {s.unit && <span className="font-sans text-[9px] font-semibold opacity-80 sm:text-xs">{s.unit}</span>}
            </span>
            {s.caption && <span className="sr-only text-[11px] leading-tight font-medium opacity-80 sm:not-sr-only">{s.caption}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
