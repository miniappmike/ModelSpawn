"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { LOOK_CATEGORIES, MAX_LOOK_LENGTH, normalizeLook, swatchFor, type LookKey, type LookLibrary, type Looks } from "@/lib/marketplace/looks";

/** A small round color dot for a look ("Pink" hair, "Olive" skin). */
export function Swatch({ value, className }: { value: string; className?: string }) {
  return <span aria-hidden="true" className={cn("h-3.5 w-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]", className)} style={{ background: swatchFor(value) }} />;
}

function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-none stroke-brand-400" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

const chip =
  "inline-flex h-8 items-center gap-1.5 rounded-full border pr-2.5 pl-2 text-[13px] whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 motion-reduce:transition-none";

/**
 * "Her looks" in the listing editor: for each category, every look used on any listing so far, with how many listed
 * models (sold and unsold) have it. One tap picks it (tap again to clear); "+ New" adds a look to the shared library.
 */
export function LookPicker({ library, value, onChange, disabled }: { library: LookLibrary; value: Looks; onChange: (next: Looks) => void; disabled?: boolean }) {
  const [adding, setAdding] = useState<LookKey | null>(null);
  const [draft, setDraft] = useState("");
  // Looks typed in this session that aren't in the library yet (they join it once she's saved).
  const [extra, setExtra] = useState<Partial<Record<LookKey, string[]>>>({});

  function set(k: LookKey, v: string | undefined) {
    const next = { ...value };
    if (v) next[k] = v;
    else delete next[k];
    onChange(next);
  }
  function commit(k: LookKey) {
    const v = normalizeLook(draft);
    setDraft("");
    setAdding(null);
    if (!v) return;
    const known = [...library[k].map((t) => t.value), ...(extra[k] ?? [])].find((x) => x.toLowerCase() === v.toLowerCase());
    if (!known) setExtra({ ...extra, [k]: [...(extra[k] ?? []), v] });
    set(k, known ?? v);
  }

  return (
    <div className="grid gap-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-neutral-100">Her looks</span>
        <span className="text-xs text-neutral-500">Numbers = models you&apos;ve listed with it</span>
      </div>
      {LOOK_CATEGORIES.map((c, ci) => {
        const picked = value[c.key];
        const tags = [...library[c.key], ...(extra[c.key] ?? []).map((v) => ({ value: v, count: 0, sold: 0, swatch: swatchFor(v) }))];
        // Her own look stays on show even if it isn't in the library (an older listing, say).
        if (picked && !tags.some((t) => t.value.toLowerCase() === picked.toLowerCase())) tags.push({ value: picked, count: 0, sold: 0, swatch: swatchFor(picked) });
        return (
          <div key={c.key} className="grid gap-2" role="group" aria-label={c.label}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold text-neutral-300">{c.label}</span>
              {ci === 0 && <span className="text-xs text-neutral-500">Tap one, or add a new one</span>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => {
                const on = !!picked && picked.toLowerCase() === t.value.toLowerCase();
                return (
                  <button
                    key={t.value}
                    type="button"
                    disabled={disabled}
                    aria-pressed={on}
                    title={t.count ? `${t.count} listed${t.sold ? `, ${t.sold} sold` : ""}` : "Not on a listed model yet"}
                    onClick={() => set(c.key, on ? undefined : t.value)}
                    className={cn(chip, on ? "border-brand-500 bg-brand-500/15 text-white" : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-neutral-500")}
                  >
                    {on ? <Check /> : <Swatch value={t.value} />}
                    {t.value}
                    <span className={cn("rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums", on ? "bg-brand-500/30 text-brand-100" : "bg-neutral-800 text-neutral-400")}>{t.count}</span>
                  </button>
                );
              })}
              {adding === c.key ? (
                <input
                  autoFocus
                  value={draft}
                  maxLength={MAX_LOOK_LENGTH}
                  placeholder={`New ${c.label.toLowerCase()}`}
                  aria-label={`New ${c.label.toLowerCase()}`}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.preventDefault(), commit(c.key));
                    if (e.key === "Escape") (setAdding(null), setDraft(""));
                  }}
                  onBlur={() => commit(c.key)}
                  className="h-8 w-40 rounded-full border border-brand-500 bg-neutral-950 px-3 text-[13px] text-neutral-100 outline-none placeholder:text-neutral-500 focus:ring-2 focus:ring-brand-500/30"
                />
              ) : (
                <button type="button" disabled={disabled} onClick={() => (setAdding(c.key), setDraft(""))} className={cn(chip, "border-dashed border-neutral-700 px-3 text-neutral-400 hover:border-neutral-500 hover:text-neutral-200")}>
                  + New
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
