"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** A dialog over the page. Full height on phones, centred on computers. Escape or the backdrop closes it. */
export function Modal({ open, onClose, title, wide, children, footer }: { open: boolean; onClose: () => void; title: string; wide?: boolean; children: React.ReactNode; footer?: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = before;
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 animate-fade-in bg-black/70 backdrop-blur-[2px]" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative flex max-h-[94dvh] w-full animate-pop-in flex-col overflow-hidden rounded-t-2xl border border-neutral-800 bg-neutral-900 shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl",
          wide ? "sm:max-w-5xl" : "sm:max-w-2xl",
        )}
      >
        <header className="flex items-center justify-between gap-3 border-b border-neutral-800 px-5 py-3.5">
          <h2 className="font-display text-base font-bold text-neutral-50">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-800 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-45", on ? "bg-brand-500" : "bg-neutral-700")}
    >
      <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[22px]" : "translate-x-0.5")} />
    </button>
  );
}

export function Chip({ active, onClick, children, className }: { active?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-[13px] font-semibold transition-colors",
        active ? "border-brand-500/70 bg-brand-500/15 text-brand-100" : "border-neutral-700 text-neutral-300 hover:border-neutral-500 hover:text-neutral-100",
        className,
      )}
    >
      {children}
    </button>
  );
}

const PLAN_STYLE: Record<string, string> = {
  pro: "bg-brand-500/15 text-brand-200 ring-brand-500/40",
  beta: "bg-iris-500/15 text-iris-200 ring-iris-500/40",
  free: "bg-neutral-800 text-neutral-300 ring-neutral-700",
};
export function PlanBadge({ plan }: { plan: string }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", PLAN_STYLE[plan] ?? PLAN_STYLE.free)}>
      {plan === "pro" ? "Pro" : plan === "beta" ? "Beta" : "Free"}
    </span>
  );
}

export function Avatar({ email, size = "md" }: { email: string | null; size?: "sm" | "md" }) {
  const letter = (email ?? "?")[0]?.toUpperCase() ?? "?";
  const hue = [...(email ?? "")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${size === "sm" ? "size-7 text-xs" : "size-9 text-sm"}`} style={{ background: `hsl(${hue} 55% 38%)` }} aria-hidden="true">
      {letter}
    </span>
  );
}

export const fieldLabel = "text-[13px] font-semibold text-neutral-300";
export const textareaClass =
  "w-full rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-3 py-2.5 text-sm leading-relaxed placeholder:text-neutral-500 hover:border-neutral-600 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-500/25";
export const selectClass =
  "h-10 w-full rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-3 text-sm text-neutral-100 hover:border-neutral-600 focus-visible:border-brand-500 focus-visible:outline-none";

const rel = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
/** "in 3 days", "2 hours ago", "yesterday" */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const diff = Date.parse(iso) - now;
  const abs = Math.abs(diff);
  if (abs < 60_000) return "just now";
  if (abs < 3_600_000) return rel.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rel.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 30 * 86_400_000) return rel.format(Math.round(diff / 86_400_000), "day");
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: abs > 300 * 86_400_000 ? "numeric" : undefined });
}

export const fileSize = (n: number) => (n === 0 ? "0 KB" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
