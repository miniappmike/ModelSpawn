"use client";

import { useEffect, useId } from "react";
import { cn } from "@/lib/utils";
import { Swatch } from "@/components/marketplace/look-picker";
import { LOOK_CATEGORIES, type LookKey } from "@/lib/marketplace/looks";
import { filterCount, lookCounts, SORTS, type MarketFilter, type PublicListing, type SortKey } from "@/lib/marketplace/view";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={cn("h-4 w-4 shrink-0 fill-none stroke-current", className)} strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-none stroke-brand-400" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

/** The "Filters" pill in the toolbar, with how many filters are on. */
export function FiltersButton({ count, open, onClick, controls }: { count: number; open: boolean; onClick: () => void; controls: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={count ? `Filters (${count} on)` : "Filters"}
      onClick={onClick}
      className={cn(
        ring,
        // Phones show only the icon (and the count), so the tabs and every control fit on one row.
        "relative inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border text-sm font-semibold max-sm:w-11 sm:h-10 sm:px-4 transition-colors duration-150 motion-reduce:transition-none",
        count || open ? "border-brand-500 bg-brand-500/12 text-neutral-50" : "border-neutral-800 bg-neutral-900/70 text-neutral-100 hover:border-neutral-600",
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round">
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      <span className="max-sm:hidden">Filters</span>
      {count > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1.5 text-[11px] font-bold text-white tabular-nums max-sm:absolute max-sm:-top-1.5 max-sm:-right-1.5">{count}</span>}
    </button>
  );
}

function SearchBox({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <label className={cn("flex h-10 items-center gap-2.5 rounded-full border border-neutral-800 bg-neutral-950 px-3.5 text-neutral-500 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/25", className)}>
      <SearchIcon />
      <span className="sr-only">Search by name or look</span>
      <input
        type="search"
        value={value}
        maxLength={80}
        placeholder="Search by name or look"
        onChange={(e) => onChange(e.target.value)}
        className="min-w-0 flex-1 bg-transparent text-sm text-neutral-100 outline-none placeholder:text-neutral-500 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="text-base leading-none text-neutral-400 hover:text-neutral-100">
          ×
        </button>
      )}
    </label>
  );
}

function LookGroups({ listings, filter, onChange, columns }: { listings: PublicListing[]; filter: MarketFilter; onChange: (f: MarketFilter) => void; columns: boolean }) {
  const counts = lookCounts(listings);
  function toggle(k: LookKey, key: string) {
    const cur = filter.looks[k] ?? [];
    const next = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
    onChange({ ...filter, looks: { ...filter.looks, [k]: next } });
  }
  return (
    <div className={cn("grid gap-5", columns && "sm:grid-cols-3 sm:gap-6")}>
      {LOOK_CATEGORIES.map((c) => (
        <div key={c.key} role="group" aria-label={c.label} className="grid content-start gap-2">
          <span className="text-[13px] font-semibold text-neutral-300">{c.label}</span>
          {counts[c.key].length ? (
            <div className="flex flex-wrap gap-1.5">
              {counts[c.key].map((t) => {
                const on = (filter.looks[c.key] ?? []).includes(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(c.key, t.key)}
                    className={cn(
                      ring,
                      "inline-flex h-8 items-center gap-1.5 rounded-full border pr-2.5 pl-2 text-[13px] whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none",
                      on ? "border-brand-500 bg-brand-500/15 text-white" : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-neutral-500",
                    )}
                  >
                    {on ? <Check /> : <Swatch value={t.value} />}
                    {t.value}
                    <span className={cn("rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums", on ? "bg-brand-500/30 text-brand-100" : "bg-neutral-800 text-neutral-400")}>{t.count}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="text-xs text-neutral-500">No models tagged yet</span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * The filter panel under the toolbar (wide screens) or a bottom sheet (phones): search, then each look category as
 * chips with how many models on this tab have it. Within a category any pick matches; across categories all must.
 */
export function FiltersPanel({
  id,
  open,
  listings,
  filter,
  onChange,
  onClose,
  sort,
  onSort,
  matches,
}: {
  id: string;
  open: boolean;
  /** The personas on the current tab (counts come from these). */
  listings: PublicListing[];
  filter: MarketFilter;
  onChange: (f: MarketFilter) => void;
  onClose: () => void;
  sort: SortKey;
  onSort: (s: SortKey) => void;
  /** How many personas match right now. */
  matches: number;
}) {
  const titleId = useId();
  const any = filterCount(filter) > 0;
  const clear = () => onChange({ looks: {}, q: "" });

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    // Phones: the sheet covers the page, so the page behind it shouldn't scroll.
    const phone = window.matchMedia("(max-width: 639px)").matches;
    const prev = document.body.style.overflow;
    if (phone) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <>
      {/* Wide screens: a panel in the page, under the toolbar. */}
      <section id={id} aria-label="Filters" className="animate-fade-up mt-4 hidden rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5 sm:grid sm:gap-5">
        <div className="flex items-center justify-between gap-3">
          <SearchBox value={filter.q} onChange={(q) => onChange({ ...filter, q })} className="w-[22rem] max-w-full" />
          <div className="flex items-center gap-4 text-sm">
            <span className="text-neutral-400 tabular-nums">
              {matches} {matches === 1 ? "match" : "matches"}
            </span>
            {any && (
              <button type="button" onClick={clear} className={cn(ring, "rounded font-semibold text-brand-400 hover:text-brand-300")}>
                Clear all
              </button>
            )}
          </div>
        </div>
        <LookGroups listings={listings} filter={filter} onChange={onChange} columns />
      </section>

      {/* Phones: a bottom sheet with sort inside and one button to see the results. */}
      <div className="fixed inset-0 z-50 sm:hidden" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" aria-label="Close filters" className="absolute inset-0 bg-black/60" onClick={onClose} />
        <div className="animate-fade-up absolute inset-x-0 bottom-0 grid max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)_auto] rounded-t-3xl border border-neutral-800 bg-neutral-900 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="grid gap-3 px-4 pt-2.5">
            <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-neutral-600" />
            <div className="flex items-center justify-between">
              <h2 id={titleId} className="font-display text-base font-semibold text-neutral-50">Filters</h2>
              {any && (
                <button type="button" onClick={clear} className={cn(ring, "rounded text-sm font-semibold text-brand-400")}>
                  Clear all
                </button>
              )}
            </div>
            <SearchBox value={filter.q} onChange={(q) => onChange({ ...filter, q })} />
          </div>
          <div className="grid content-start gap-5 overflow-y-auto overscroll-contain px-4 py-4">
            <LookGroups listings={listings} filter={filter} onChange={onChange} columns={false} />
            <div role="group" aria-label="Sort" className="grid gap-2">
              <span className="text-[13px] font-semibold text-neutral-300">Sort</span>
              <div className="flex flex-wrap gap-1.5">
                {SORTS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={s.key === sort}
                    onClick={() => onSort(s.key)}
                    className={cn(ring, "h-8 rounded-full border px-3 text-[13px]", s.key === sort ? "border-brand-500 bg-brand-500/15 text-white" : "border-neutral-700 bg-neutral-900 text-neutral-200")}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="px-4 pt-1">
            <button type="button" onClick={onClose} className={cn(ring, "h-12 w-full rounded-full bg-brand-500 text-[15px] font-semibold text-white active:scale-[0.99]")}>
              {matches ? `Show ${matches} ${matches === 1 ? "model" : "models"}` : "No models match"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
