"use client";

import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import { setUseInTools } from "@/app/(app)/characters/[id]/listing-actions";

/**
 * Admin-only switch on her Edit listing page: a listed (or sold) character is left out of the admin's tool menus;
 * switched on, she shows in them again. Saved at once.
 */
export function UseInTools({ characterId, initial }: { characterId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string>();
  const [busy, start] = useTransition();

  const flip = () => {
    const next = !on;
    setOn(next);
    setError(undefined);
    start(async () => {
      const r = await setUseInTools(characterId, next);
      if (!r.ok) {
        setOn(!next);
        setError(r.error);
      }
    });
  };

  return (
    <div className="flex items-start gap-3 rounded-xl border border-neutral-800 bg-white/[0.02] px-3.5 py-3">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="use-in-tools-label"
        aria-describedby="use-in-tools-hint"
        disabled={busy}
        onClick={flip}
        className={cn("relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-70", on ? "bg-brand-500" : "bg-neutral-700")}
      >
        <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[22px]" : "translate-x-0.5")} />
      </button>
      <div className="grid min-w-0 gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span id="use-in-tools-label" className="text-sm font-semibold text-neutral-100">Use her in my tools</span>
          <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-neutral-400 ring-1 ring-neutral-700">Admin only</span>
        </div>
        <span id="use-in-tools-hint" className="text-xs leading-relaxed text-neutral-400">
          She shows in Inject, Director, Variants and your other tool menus. Only you see this; shoppers and buyers don&apos;t.
        </span>
        {error && <span role="alert" className="text-xs text-red-300">{error}</span>}
      </div>
    </div>
  );
}
