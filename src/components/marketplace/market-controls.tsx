"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CardsIcon, GridIcon } from "@/components/icons";
import { SORTS, type SortKey, type ViewMode } from "@/lib/marketplace/view";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";
/** Toolbar controls use 44px mobile touch targets and 40px desktop pills. */
const field = "inline-flex h-11 items-center rounded-full sm:h-10 border border-neutral-800 transition-colors duration-150 motion-reduce:transition-none";

/** Available / Sold: white pill when active, outlined when not, each with a small count badge. */
export function TabPills<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { key: T; label: string; count: number; accent?: boolean }[];
  value: T;
  onChange: (t: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label="Marketplace" className={cn("flex min-w-0 items-center gap-1.5 sm:gap-3", className)}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cn(
              field,
              ring,
              "shrink-0 justify-center gap-1 px-1.5 text-xs font-semibold sm:gap-2 sm:px-4 sm:text-sm",
              on ? "border-white bg-white text-neutral-950" : "text-neutral-300 hover:border-neutral-600 hover:text-neutral-50",
            )}
          >
            {t.label}
            <span className={cn("rounded-full px-1 py-px text-xs font-semibold tabular-nums sm:px-1.5", t.accent && t.count ? "bg-brand-500 text-white" : on ? "bg-neutral-950/10 text-neutral-700" : "bg-neutral-800 text-neutral-400")}>{t.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One sort dropdown (button + listbox). Arrows move, Enter/Space picks, Esc or an outside click closes. It only reorders. */
export function SortControl({ value, onChange }: { value: SortKey; onChange: (s: SortKey) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const current = SORTS.find((s) => s.key === value) ?? SORTS[0];

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function show() {
    setHi(Math.max(0, SORTS.findIndex((s) => s.key === value)));
    setOpen(true);
  }
  function choose(i: number) {
    onChange(SORTS[i].key);
    setOpen(false);
    btn.current?.focus();
  }
  function onKey(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), show());
      return;
    }
    if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => (h + 1) % SORTS.length));
    else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => (h - 1 + SORTS.length) % SORTS.length));
    else if (e.key === "Home") (e.preventDefault(), setHi(0));
    else if (e.key === "End") (e.preventDefault(), setHi(SORTS.length - 1));
    else if (e.key === "Enter" || e.key === " ") (e.preventDefault(), choose(hi));
    else if (e.key === "Escape") (e.preventDefault(), setOpen(false));
    else if (e.key === "Tab") setOpen(false);
  }

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={onKey}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Sort: ${current.label}`}
        onClick={() => (open ? setOpen(false) : show())}
        className={cn(field, ring, "justify-center gap-2 bg-neutral-900/70 text-sm font-semibold text-neutral-100 hover:border-neutral-600 max-sm:w-11 sm:justify-between sm:pr-3 sm:pl-4")}
      >
        {/* Phones show only an up/down arrows icon, so the tabs and every control fit on one row. */}
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px] fill-none stroke-current sm:hidden" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />
        </svg>
        <span className="truncate max-sm:hidden">
          <span className="font-medium text-neutral-400">Sort: </span>
          {current.label}
        </span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className={cn("h-4 w-4 shrink-0 fill-none stroke-current text-neutral-400 transition-transform duration-150 motion-reduce:transition-none max-sm:hidden", open && "rotate-180")} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Sort by"
          aria-activedescendant={`${listId}-${hi}`}
          tabIndex={-1}
          ref={(el) => el?.focus({ preventScroll: true })}
          className="animate-fade-up absolute top-full right-0 z-30 mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-neutral-800 bg-neutral-900 p-1.5 shadow-2xl shadow-black/60 focus:outline-none"
        >
          {SORTS.map((s, i) => (
            <li
              key={s.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={s.key === value}
              onPointerEnter={() => setHi(i)}
              onClick={() => choose(i)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm", i === hi ? "bg-neutral-800 text-neutral-50" : "text-neutral-300", s.key === value && "font-semibold")}
            >
              {s.label}
              {s.key === value && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-brand-400" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12 5 5 9-10" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Cards (the coverflow) or Grid: two 36px icon buttons in a pill track. */
export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const items = [
    { key: "cards" as const, label: "Cards", Icon: CardsIcon },
    { key: "grid" as const, label: "Grid", Icon: GridIcon },
  ];
  return (
    <div role="group" aria-label="View" className={cn(field, "shrink-0 bg-neutral-900/70 max-sm:h-auto sm:gap-0.5 sm:p-0.5")}>
      {items.map(({ key, label, Icon }) => {
        const on = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            aria-label={`${label} view`}
            title={`${label} view`}
            onClick={() => onChange(key)}
            className={cn(ring, "inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 duration-150 motion-reduce:transition-none", on ? "bg-neutral-700 text-neutral-50" : "text-neutral-400 hover:text-neutral-100")}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}
