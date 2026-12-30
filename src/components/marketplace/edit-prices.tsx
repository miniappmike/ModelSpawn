"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { loadPriceTable, saveListingPrices } from "@/app/(app)/marketplace/admin-actions";
import type { PriceRow } from "@/lib/marketplace/admin-data";
import { applyCompareMode, applyPriceMode, COMPARE_MODES, PRICE_MODES, readAmount, readCount, type CompareMode, type PriceChange, type PriceMode } from "@/lib/marketplace/bulk-prices";
import { centsToDollars, DEFAULT_COMPARE_CENTS, verifiedDealPercent, dollarsToCents } from "@/lib/marketplace/listing-input";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";
const money = (cents: number) => "$" + centsToDollars(cents).replace(/\.00$/, "");
const DEFAULT_LABEL = money(DEFAULT_COMPARE_CENTS);

function TagIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("h-4 w-4 shrink-0 fill-none stroke-current", className)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </svg>
  );
}

/** The admin's "Prices" pill beside Filters on /marketplace (icon only on phones). Opens the Edit prices pop-up. */
export function EditPricesButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="Edit prices"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          ring,
          "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-brand-500/45 bg-brand-500/8 text-sm font-semibold text-brand-300 transition-colors duration-150 hover:border-brand-500 hover:bg-brand-500/15 max-sm:w-11 sm:h-10 sm:px-4 motion-reduce:transition-none",
        )}
      >
        <TagIcon />
        <span className="max-sm:hidden">Prices</span>
      </button>
      {open && <EditPricesDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** One row's current inputs (text as typed) next to what is saved. */
interface Edit {
  price: string;
  /** Empty = use the default. */
  compare: string;
  views: string;
  likes: string;
}
const editOf = (r: PriceRow): Edit => ({ price: centsToDollars(r.priceCents), compare: r.compareCents ? centsToDollars(r.compareCents) : "", views: String(r.views), likes: String(r.likes) });

/** What a row's inputs mean: cents (price null when unreadable, compare undefined when unreadable and null for the default) and counts (null when unreadable). */
function parsed(e: Edit): { price: number | null; compare: number | null | undefined; views: number | null; likes: number | null } {
  const price = dollarsToCents(e.price);
  const compare = e.compare.trim() === "" ? null : (dollarsToCents(e.compare) ?? undefined);
  return { price, compare, views: readCount(e.views), likes: readCount(e.likes) };
}

const STATUS: Record<string, { label: string; className: string }> = {
  available: { label: "Live", className: "bg-emerald-500/12 text-emerald-300" },
  reserved: { label: "In checkout", className: "bg-emerald-500/12 text-emerald-300" },
  draft: { label: "Draft", className: "bg-brand-500/12 text-brand-300" },
  delisted: { label: "Delisted", className: "bg-neutral-800 text-neutral-400" },
};

function Check({ on, mixed }: { on: boolean; mixed?: boolean }) {
  return (
    <span aria-hidden="true" className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px]", on || mixed ? "border-brand-500 bg-brand-500" : "border-neutral-600")}>
      {mixed ? (
        <svg viewBox="0 0 24 24" className="h-3 w-3 stroke-white" strokeWidth="3.5" strokeLinecap="round"><path d="M6 12h12" /></svg>
      ) : on ? (
        <svg viewBox="0 0 24 24" className="h-3 w-3 fill-none stroke-white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
      ) : null}
    </span>
  );
}

const selectClass = cn(ring, "h-10 min-w-0 rounded-[10px] border border-neutral-700 bg-neutral-900 px-3 text-sm text-neutral-100");

function MoneyInput({ value, onChange, unit = "$", label, changed, placeholder, className }: { value: string; onChange: (v: string) => void; unit?: "$" | "%"; label: string; changed?: boolean; placeholder?: string; className?: string }) {
  return (
    <label className={cn("flex h-10 items-center gap-1 rounded-[10px] border bg-neutral-950/60 px-3 text-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/25", changed ? "border-brand-500/60" : "border-neutral-700", className)}>
      {unit === "$" && <span className="text-neutral-500">$</span>}
      <input aria-label={label} inputMode="decimal" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 bg-transparent text-neutral-50 outline-none placeholder:text-neutral-500" />
      {unit === "%" && <span className="text-neutral-500">%</span>}
    </label>
  );
}

const EYE_PATH = (
  <>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>
);
const HEART_PATH = <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />;

/** A views or likes box with its icon. */
function CountInput({ value, onChange, icon, label, changed, className }: { value: string; onChange: (v: string) => void; icon: "views" | "likes"; label: string; changed?: boolean; className?: string }) {
  return (
    <label className={cn("flex h-10 items-center gap-1.5 rounded-[10px] border bg-neutral-950/60 px-2.5 text-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/25", changed ? "border-brand-500/60" : "border-neutral-700", className)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 fill-none stroke-current text-neutral-500" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {icon === "views" ? EYE_PATH : HEART_PATH}
      </svg>
      <input aria-label={label} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 bg-transparent text-neutral-50 tabular-nums outline-none" />
    </label>
  );
}

/** One bulk picker: a mode, an amount and Apply. */
function Picker<M extends string>({
  label,
  modes,
  mode,
  setMode,
  amount,
  setAmount,
  onApply,
  count,
}: {
  label: string;
  modes: readonly { key: M; label: string; unit: "$" | "%" | null }[];
  mode: M;
  setMode: (m: M) => void;
  amount: string;
  setAmount: (v: string) => void;
  onApply: () => void;
  count: number;
}) {
  const unit = modes.find((m) => m.key === mode)?.unit ?? null;
  return (
    <div className="grid gap-1.5 sm:flex sm:items-center sm:gap-2">
      <span className="text-xs font-semibold text-neutral-400">{label}</span>
      <div className="grid grid-cols-[1fr_92px_auto] gap-1.5 sm:flex sm:gap-2">
        <select aria-label={`${label}: how to change it`} value={mode} onChange={(e) => setMode(e.target.value as M)} className={cn(selectClass, "sm:w-[150px]")}>
          {modes.map((m) => (
            <option key={m.key} value={m.key}>
              {m.key === "default" ? `Use default (${DEFAULT_LABEL})` : m.label}
            </option>
          ))}
        </select>
        {unit ? (
          <MoneyInput label={`${label} amount`} unit={unit} value={amount} onChange={setAmount} className="sm:w-24" />
        ) : (
          <span className="sm:hidden" />
        )}
        <Button type="button" variant="secondary" className="h-10" disabled={count === 0} onClick={onApply}>
          <span className="sm:hidden">Apply</span>
          <span className="max-sm:hidden">Apply to {count}</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * The admin's "Edit prices" pop-up: every unsold listing (live, drafts, delisted) with its views, likes, price, compare
 * price and the deal tag shoppers will see. Views and likes can be typed in a row (saved like the listing editor's
 * fields: real ones keep adding on top), and save on their own. Tick models and use the Price and Compare price pickers to change them together,
 * or type in a row. Nothing is saved until Save changes; changed values show the old one struck through.
 * Phones get it full screen with the rows as cards. Escape or the backdrop closes it.
 */
function EditPricesDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [rows, setRows] = useState<PriceRow[] | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [priceMode, setPriceMode] = useState<PriceMode>("set");
  const [priceAmount, setPriceAmount] = useState("");
  const [compareMode, setCompareMode] = useState<CompareMode>("set");
  const [compareAmount, setCompareAmount] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean }>();
  const [saving, startSave] = useTransition();
  const closeRef = useRef<HTMLButtonElement>(null);
  const dirtyRef = useRef(false);

  async function load() {
    const r = await loadPriceTable();
    if (!r.ok) return setLoadError(r.error);
    setRows(r.rows);
    setEdits(Object.fromEntries(r.rows.map((x) => [x.id, editOf(x)])));
    setPicked((p) => new Set([...p].filter((id) => r.rows.some((x) => x.id === id))));
  }
  useEffect(() => {
    void load();
  }, []);

  const changes = useMemo(() => {
    const out: (PriceChange & { name: string })[] = [];
    for (const r of rows ?? []) {
      const e = edits[r.id];
      if (!e) continue;
      const v = parsed(e);
      const c: PriceChange & { name: string } = { id: r.id, name: r.name };
      if (v.price !== null && v.price !== r.priceCents) c.priceCents = v.price;
      if (v.compare !== undefined && v.compare !== r.compareCents) c.compareCents = v.compare;
      // Views and likes are saved together (the server stores both as one adjustment).
      if (v.views !== null && v.likes !== null && (v.views !== r.views || v.likes !== r.likes)) {
        c.views = v.views;
        c.likes = v.likes;
      }
      if (c.priceCents !== undefined || c.compareCents !== undefined || c.views !== undefined) out.push(c);
    }
    return out;
  }, [rows, edits]);
  const byId = new Map((rows ?? []).map((r) => [r.id, r]));
  const nChanges = changes.reduce((n, c) => {
    const r = byId.get(c.id);
    return n + (c.priceCents !== undefined ? 1 : 0) + (c.compareCents !== undefined ? 1 : 0) + (r && c.views !== undefined && c.views !== r.views ? 1 : 0) + (r && c.likes !== undefined && c.likes !== r.likes ? 1 : 0);
  }, 0);
  const invalid = (rows ?? []).filter((r) => {
    const v = parsed(edits[r.id] ?? editOf(r));
    return v.price === null || v.compare === undefined || v.views === null || v.likes === null;
  });
  dirtyRef.current = nChanges > 0;

  const close = useRef(onClose);
  useEffect(() => {
    close.current = () => {
      if (dirtyRef.current && !window.confirm("Close without saving your changes?")) return;
      onClose();
    };
  });
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = was;
      window.removeEventListener("keydown", key);
    };
  }, []);

  const all = rows ?? [];
  const allPicked = all.length > 0 && all.every((r) => picked.has(r.id));
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const setEdit = (id: string, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  function applyPrice() {
    const amount = readAmount(priceAmount);
    let skipped = 0;
    const next = { ...edits };
    for (const r of all) {
      if (!picked.has(r.id)) continue;
      const now = parsed(next[r.id]).price ?? r.priceCents;
      const out = applyPriceMode(now, priceMode, amount);
      if (out === null) skipped++;
      else next[r.id] = { ...next[r.id], price: centsToDollars(out) };
    }
    setEdits(next);
    setNote(skipped ? { text: priceMode !== "end99" && amount === null ? "Type an amount first." : `${skipped} ${skipped === 1 ? "price" : "prices"} would end up outside $0.50 to $100,000, so ${skipped === 1 ? "it was" : "they were"} left as is.`, bad: true } : undefined);
  }
  function applyCompare() {
    const amount = readAmount(compareAmount);
    let skipped = 0;
    const next = { ...edits };
    for (const r of all) {
      if (!picked.has(r.id)) continue;
      const v = parsed(next[r.id]);
      const out = applyCompareMode(v.compare === undefined ? r.compareCents : v.compare, v.price ?? r.priceCents, compareMode, amount);
      if (out === undefined) skipped++;
      else next[r.id] = { ...next[r.id], compare: out === null ? "" : centsToDollars(out) };
    }
    setEdits(next);
    setNote(skipped ? { text: amount === null ? "Type an amount first." : `${skipped} compare ${skipped === 1 ? "price" : "prices"} would end up outside $0.50 to $100,000, so ${skipped === 1 ? "it was" : "they were"} left as is.`, bad: true } : undefined);
  }
  function undo() {
    setEdits(Object.fromEntries(all.map((x) => [x.id, editOf(x)])));
    setNote(undefined);
  }
  function save() {
    if (invalid.length) return setNote({ text: `Check ${invalid.map((r) => r.name).join(", ")}: enter prices in dollars, like 29.99, and views and likes as whole numbers.`, bad: true });
    setNote(undefined);
    startSave(async () => {
      const r = await saveListingPrices(changes.map(({ name: _n, ...c }) => c));
      if (!r.ok) return setNote({ text: r.error, bad: true });
      router.refresh();
      await load();
      setNote(
        r.failed.length
          ? { text: `Saved ${r.saved}. Not saved: ${r.failed.map((f) => `${f.name || "a listing"} (${f.error})`).join("; ")}`, bad: true }
          : { text: `Saved changes for ${r.saved} ${r.saved === 1 ? "model" : "models"}.` },
      );
    });
  }

  const struck = (text: string) => <span className="text-xs text-neutral-500 line-through">{text}</span>;
  const statusPill = (r: PriceRow) => {
    const s = STATUS[r.status] ?? STATUS.delisted;
    return <span className={cn("inline-flex h-[22px] items-center rounded-full px-2 text-[11px] font-semibold whitespace-nowrap", s.className)}>{s.label}</span>;
  };
  /** What each row's inputs mean now: price, compare (with the default filled in) and whether each changed. */
  const view = (r: PriceRow) => {
    const e = edits[r.id] ?? editOf(r);
    const v = parsed(e);
    const price = v.price ?? r.priceCents;
    const compare = v.compare === undefined ? r.compareCents : v.compare;
    return {
      e,
      price,
      compare,
      priceChanged: v.price !== null && v.price !== r.priceCents,
      compareChanged: v.compare !== undefined && v.compare !== r.compareCents,
      viewsChanged: v.views !== null && v.views !== r.views,
      likesChanged: v.likes !== null && v.likes !== r.likes,
    };
  };
  const dealTag = (price: number, long: boolean) => {
    const pct = verifiedDealPercent(price);
    return pct ? (
      <span className="inline-flex h-[22px] items-center rounded-md border border-emerald-500/35 px-1.5 text-[11px] font-bold whitespace-nowrap text-emerald-300">
        -{pct}%{long && " vs. select models"}
      </span>
    ) : (
      <span className="text-[11px] text-neutral-500">{long ? "No deal tag" : "No tag"}</span>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-stretch justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-8"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit prices and stats"
        className="flex h-full w-full flex-col overflow-hidden bg-neutral-950 sm:h-auto sm:max-h-full sm:max-w-[1200px] sm:rounded-[20px] sm:border sm:border-neutral-800 sm:shadow-[0_40px_120px_-20px_rgb(0_0_0/0.9)]"
      >
        <div className="flex items-start gap-2.5 border-b border-neutral-800 px-3.5 pt-3.5 pb-3 sm:px-5 sm:pt-[18px] sm:pb-3.5">
          <TagIcon className="mt-1 text-brand-400" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold text-neutral-50 sm:text-[19px]">Edit prices and stats</h2>
            <p className="mt-0.5 text-[13px] text-neutral-400">
              Tick models to edit prices, internal reference prices, views and likes. Public deal tags compare against the verified $79 offer; internal references do not affect them. Real views and likes keep adding on top. Sold models aren&apos;t listed.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close"
            onClick={() => close.current()}
            className={cn(ring, "flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-neutral-700 bg-neutral-900 text-neutral-100 transition-colors hover:border-neutral-500 hover:bg-neutral-800")}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {/* Selection and the two bulk pickers. */}
        <div className="grid gap-2.5 border-b border-neutral-800 bg-neutral-900/60 px-3.5 py-3 sm:px-5 sm:py-3.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            <button type="button" aria-label={allPicked ? "Clear selection" : "Select all"} onClick={() => setPicked(allPicked ? new Set() : new Set(all.map((r) => r.id)))} className={cn(ring, "rounded-md")}>
              <Check on={allPicked} mixed={!allPicked && picked.size > 0} />
            </button>
            <b className="text-neutral-50">
              {picked.size} of {all.length} selected
            </b>
            {!allPicked && all.length > 0 && (
              <button type="button" onClick={() => setPicked(new Set(all.map((r) => r.id)))} className={cn(ring, "rounded font-semibold text-brand-300 hover:text-brand-200")}>
                Select all
              </button>
            )}
            {picked.size > 0 && (
              <button type="button" onClick={() => setPicked(new Set())} className={cn(ring, "rounded text-neutral-400 hover:text-neutral-200")}>
                Clear
              </button>
            )}
          </div>
          <div className="grid gap-2.5 lg:flex lg:flex-nowrap lg:gap-7">
            <Picker label="Price" modes={PRICE_MODES} mode={priceMode} setMode={setPriceMode} amount={priceAmount} setAmount={setPriceAmount} onApply={applyPrice} count={picked.size} />
            <Picker label="Internal reference" modes={COMPARE_MODES} mode={compareMode} setMode={setCompareMode} amount={compareAmount} setAmount={setCompareAmount} onApply={applyCompare} count={picked.size} />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loadError ? (
            <p role="alert" className="p-6 text-center text-sm text-red-300">{loadError}</p>
          ) : !rows ? (
            <p className="p-6 text-center text-sm text-neutral-400">Loading your listings...</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-neutral-400">No listings yet. Press List on marketplace on a character to start one.</p>
          ) : (
            <>
              {/* Wide screens: a table. */}
              <table className="w-full border-collapse max-md:hidden">
                <thead>
                  <tr className="border-b border-neutral-800 text-left text-xs font-semibold text-neutral-400">
                    <th className="w-11 py-2.5 pr-3 pl-5"><span className="sr-only">Selected</span></th>
                    <th className="px-3 py-2.5">Model</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Views</th>
                    <th className="px-3 py-2.5">Likes</th>
                    <th className="px-3 py-2.5">Price</th>
                    <th className="px-3 py-2.5">Internal reference</th>
                    <th className="px-3 py-2.5">Shoppers see</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const v = view(r);
                    const on = picked.has(r.id);
                    return (
                      <tr key={r.id} className={cn("border-b border-neutral-900", on && "bg-brand-500/5")}>
                        <td className="py-2.5 pr-3 pl-5">
                          <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${r.name}`} onClick={() => toggle(r.id)} className={cn(ring, "rounded-md")}>
                            <Check on={on} />
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <button type="button" onClick={() => toggle(r.id)} className="flex items-center gap-3 text-left">
                            {r.cover ? (
                              // eslint-disable-next-line @next/next/no-img-element -- signed storage link
                              <img src={r.cover} alt="" className="h-[52px] w-10 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <span className="h-[52px] w-10 shrink-0 rounded-lg bg-neutral-800" />
                            )}
                            <b className="text-[15px] text-neutral-50">{r.name}</b>
                          </button>
                        </td>
                        <td className="px-3 py-2.5">{statusPill(r)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <CountInput icon="views" label={`${r.name} views`} value={v.e.views} onChange={(t) => setEdit(r.id, { views: t })} changed={v.viewsChanged} className="w-[92px]" />
                            {v.viewsChanged && struck(r.views.toLocaleString("en-US"))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <CountInput icon="likes" label={`${r.name} likes`} value={v.e.likes} onChange={(t) => setEdit(r.id, { likes: t })} changed={v.likesChanged} className="w-[80px]" />
                            {v.likesChanged && struck(r.likes.toLocaleString("en-US"))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <MoneyInput label={`${r.name} price`} value={v.e.price} onChange={(t) => setEdit(r.id, { price: t })} changed={v.priceChanged} className="w-[112px]" />
                            {v.priceChanged && struck(money(r.priceCents))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <MoneyInput label={`${r.name} compare price`} value={v.e.compare} placeholder={`${DEFAULT_LABEL.slice(1)} default`} onChange={(t) => setEdit(r.id, { compare: t })} changed={v.compareChanged} className="w-[112px]" />
                            {v.compareChanged && struck(r.compareCents ? money(r.compareCents) : DEFAULT_LABEL)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-2">
                            <b className="text-neutral-50">{money(v.price)}</b>
                            {dealTag(v.price, true)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Phones and small tablets: one card per model. */}
              <ul className="md:hidden">
                {rows.map((r) => {
                  const v = view(r);
                  const on = picked.has(r.id);
                  return (
                    <li key={r.id} className={cn("grid grid-cols-[auto_44px_1fr] items-center gap-2.5 border-b border-neutral-900 px-3.5 py-3", on && "bg-brand-500/5")}>
                      <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${r.name}`} onClick={() => toggle(r.id)} className={cn(ring, "-m-2 rounded-md p-2")}>
                        <Check on={on} />
                      </button>
                      <button type="button" onClick={() => toggle(r.id)} aria-hidden="true" tabIndex={-1}>
                        {r.cover ? (
                          // eslint-disable-next-line @next/next/no-img-element -- signed storage link
                          <img src={r.cover} alt="" className="h-14 w-11 rounded-lg object-cover" />
                        ) : (
                          <span className="block h-14 w-11 rounded-lg bg-neutral-800" />
                        )}
                      </button>
                      <div className="grid min-w-0 gap-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <b className="truncate text-[15px] text-neutral-50">{r.name}</b>
                          {statusPill(r)}
                          <span className="flex-1" />
                          {dealTag(v.price, false)}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-neutral-400">Price</div>
                            <MoneyInput label={`${r.name} price`} value={v.e.price} onChange={(t) => setEdit(r.id, { price: t })} changed={v.priceChanged} className="h-9" />
                            {v.priceChanged && <div className="mt-0.5">{struck(money(r.priceCents))}</div>}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-neutral-400">Internal reference</div>
                            <MoneyInput label={`${r.name} compare price`} value={v.e.compare} placeholder={`${DEFAULT_LABEL.slice(1)} default`} onChange={(t) => setEdit(r.id, { compare: t })} changed={v.compareChanged} className="h-9" />
                            {v.compareChanged && <div className="mt-0.5">{struck(r.compareCents ? money(r.compareCents) : `Default ${DEFAULT_LABEL}`)}</div>}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-neutral-400">Views</div>
                            <CountInput icon="views" label={`${r.name} views`} value={v.e.views} onChange={(t) => setEdit(r.id, { views: t })} changed={v.viewsChanged} className="h-9" />
                            {v.viewsChanged && <div className="mt-0.5">{struck(r.views.toLocaleString("en-US"))}</div>}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-neutral-400">Likes</div>
                            <CountInput icon="likes" label={`${r.name} likes`} value={v.e.likes} onChange={(t) => setEdit(r.id, { likes: t })} changed={v.likesChanged} className="h-9" />
                            {v.likesChanged && <div className="mt-0.5">{struck(r.likes.toLocaleString("en-US"))}</div>}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {note && (
          <p role={note.bad ? "alert" : "status"} className={cn("border-t border-neutral-800 px-3.5 py-2 text-[13px] sm:px-5", note.bad ? "text-red-300" : "text-emerald-300")}>
            {note.text}
          </p>
        )}
        <div className="flex items-center gap-2.5 border-t border-neutral-800 bg-neutral-900/60 px-3.5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5">
          <span className="min-w-0 flex-1 text-[13px] text-neutral-400">
            {nChanges ? (
              <>
                <b className="text-brand-300">
                  {nChanges} {nChanges === 1 ? "change" : "changes"}
                </b>
                <span className="max-sm:hidden">
                  {" "}
                  on {changes.length} {changes.length === 1 ? "model" : "models"}. Nothing is saved until you press Save.
                </span>
              </>
            ) : (
              "No changes yet"
            )}
          </span>
          <Button type="button" variant="outline" className="h-10" disabled={!nChanges || saving} onClick={undo}>
            <span className="sm:hidden">Undo</span>
            <span className="max-sm:hidden">Undo changes</span>
          </Button>
          <Button type="button" className="h-10" disabled={!nChanges || saving} onClick={save}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
