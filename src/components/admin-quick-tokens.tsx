"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { adjustTokens } from "@/app/(app)/admin/actions";
import { Input } from "@/components/ui/input";
import { TokenIcon } from "@/components/token-icon";
import { cn } from "@/lib/utils";

const QUICK = [10, 50, 100, 500];

/**
 * Admin → People: someone's token balance as a button that opens "Add tokens" right from the list (no need to open
 * their page). Quick amounts or any number, an optional note, then Add. Removing stays on their page.
 */
export function QuickTokens({ userId, email, tokens, className }: { userId: string; email: string | null; tokens: number; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean }>();
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const n = Math.trunc(Number(amount));
  const valid = Number.isFinite(n) && n > 0 && n <= 1_000_000;
  const who = email ?? "this person";

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    setAmount("");
    setNote("");
    setMsg(undefined);
  };
  const add = () => {
    if (!valid || pending) return;
    start(async () => {
      const r = await adjustTokens({ userId, delta: n, note });
      if (!r.ok) return setMsg({ text: r.error, ok: false });
      setMsg({ text: `Added ${n.toLocaleString()}. Balance is now ${r.balance.toLocaleString()}.`, ok: true });
      setAmount("");
      setNote("");
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Add tokens to ${who}`}
        aria-label={`${tokens.toLocaleString()} tokens. Add tokens to ${who}`}
        className={cn("group inline-flex items-center gap-1 rounded-md px-1.5 py-1 tabular-nums text-neutral-100 ring-1 ring-transparent hover:bg-emerald-500/10 hover:ring-emerald-400/40", className)}
      >
        <TokenIcon className="h-3.5 w-3.5" />
        {tokens.toLocaleString()}
        <span aria-hidden="true" className="ml-0.5 grid h-4 w-4 place-items-center rounded-full bg-emerald-500/20 text-[11px] font-bold leading-none text-emerald-300 group-hover:bg-emerald-500/35">+</span>
      </button>
      {/* On document.body so the panels around the list (which clip and stack) can't trap it. */}
      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div role="dialog" aria-modal="true" aria-labelledby={`qt-${userId}`} className="w-full max-w-sm animate-pop-in rounded-t-2xl border border-neutral-800 bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id={`qt-${userId}`} className="font-display text-lg font-bold text-neutral-50">Add tokens</h3>
                <p className="truncate text-xs text-neutral-400">{who} · has {tokens.toLocaleString()}</p>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100">✕</button>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setAmount(String(q))}
                  className={cn("rounded-lg py-2 text-sm font-semibold tabular-nums ring-1", n === q ? "bg-emerald-500/20 text-emerald-200 ring-emerald-400/60" : "bg-neutral-800/70 text-neutral-200 ring-neutral-700 hover:bg-neutral-800")}
                >
                  +{q}
                </button>
              ))}
            </div>
            <form
              className="mt-3 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                add();
              }}
            >
              <Input ref={input} type="number" min={1} inputMode="numeric" placeholder="Or any number" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Number of tokens" className="tabular-nums" />
              <Input placeholder="Note (optional, e.g. beta thank-you)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} aria-label="Note" />
              <button type="submit" disabled={!valid || pending} className="mt-1 rounded-lg bg-emerald-500 px-3 py-2.5 text-sm font-semibold text-white hover:bg-emerald-400 disabled:opacity-40">
                {pending ? "Adding…" : valid ? `Add ${n.toLocaleString()} tokens` : "Add tokens"}
              </button>
              {msg && <p role="status" className={cn("text-sm", msg.ok ? "text-emerald-300" : "text-red-400")}>{msg.text}</p>}
              <p className="text-xs text-neutral-500">Added tokens never expire. To remove tokens, open their page.</p>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
