"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { setTokenBalance } from "@/app/(app)/admin/actions";
import { Input } from "@/components/ui/input";
import { TokenIcon } from "@/components/token-icon";
import { cn } from "@/lib/utils";

const QUICK = [10, 50, 100, 500];

/**
 * Admin → People: someone's token balance as a button that opens their tokens. The box holds their balance: type any
 * number to set it exactly (more adds, less removes), or press a quick amount to add to it. Optional note.
 */
export function QuickTokens({ userId, email, tokens, className }: { userId: string; email: string | null; tokens: number; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(tokens));
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ text: string; ok: boolean }>();
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const [base, setBase] = useState(tokens);
  const n = amount.trim() === "" ? NaN : Number(amount);
  const valid = Number.isInteger(n) && n >= 0 && n <= 1_000_000;
  const delta = valid ? n - base : 0;
  const who = email ?? "this person";

  useEffect(() => {
    if (!open) return;
    input.current?.select();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const show = () => {
    setBase(tokens);
    setAmount(String(tokens));
    setNote("");
    setMsg(undefined);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const save = () => {
    if (!valid || delta === 0 || pending) return;
    if (delta < 0 && !window.confirm(`Remove ${(-delta).toLocaleString()} tokens from ${who}? Their balance will be ${n.toLocaleString()}.`)) return;
    start(async () => {
      const r = await setTokenBalance({ userId, balance: n, note });
      if (!r.ok) return setMsg({ text: r.error, ok: false });
      setBase(r.balance);
      setAmount(String(r.balance));
      setNote("");
      setMsg({ text: `Saved. Balance is now ${r.balance.toLocaleString()}.`, ok: true });
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={show}
        title={`Change ${who}'s tokens`}
        aria-label={`${tokens.toLocaleString()} tokens. Change ${who}'s tokens`}
        className={cn("group inline-flex items-center gap-1 rounded-md px-1.5 py-1 tabular-nums text-neutral-100 ring-1 ring-transparent hover:bg-emerald-500/10 hover:ring-emerald-400/40", className)}
      >
        <TokenIcon className="h-3.5 w-3.5" />
        {tokens.toLocaleString()}
        <span aria-hidden="true" className="ml-0.5 grid h-4 w-4 place-items-center rounded-full bg-emerald-500/20 text-[11px] font-bold leading-none text-emerald-300 group-hover:bg-emerald-500/35">±</span>
      </button>
      {/* On document.body so the panels around the list (which clip and stack) can't trap it. */}
      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div role="dialog" aria-modal="true" aria-labelledby={`qt-${userId}`} className="w-full max-w-sm animate-pop-in rounded-t-2xl border border-neutral-800 bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 id={`qt-${userId}`} className="font-display text-lg font-bold text-neutral-50">Tokens</h3>
                <p className="truncate text-xs text-neutral-400">{who} · has {base.toLocaleString()}</p>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100">✕</button>
            </div>
            <form
              className="mt-4 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <label htmlFor={`qt-n-${userId}`} className="text-xs font-semibold text-neutral-300">Balance</label>
              <div className="relative">
                <Input id={`qt-n-${userId}`} ref={input} type="number" min={0} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-12 pr-16 text-lg font-semibold tabular-nums" />
                {valid && delta !== 0 && (
                  <span className={cn("pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold tabular-nums", delta > 0 ? "text-emerald-300" : "text-red-300")}>
                    {delta > 0 ? `+${delta.toLocaleString()}` : `−${(-delta).toLocaleString()}`}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setAmount(String((valid ? n : base) + q))}
                    className="rounded-lg bg-neutral-800/70 py-2 text-sm font-semibold tabular-nums text-neutral-200 ring-1 ring-neutral-700 hover:bg-neutral-800"
                  >
                    +{q}
                  </button>
                ))}
              </div>
              <Input placeholder="Note (optional, e.g. beta thank-you)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} aria-label="Note" className="h-12 text-base sm:h-10 sm:text-sm" />
              <button
                type="submit"
                disabled={!valid || delta === 0 || pending}
                className={cn("mt-1 rounded-lg px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-40", delta < 0 ? "bg-red-500 hover:bg-red-400" : "bg-emerald-500 hover:bg-emerald-400")}
              >
                {pending ? "Saving…" : !valid ? "Enter a whole number from 0" : delta === 0 ? "Type a new balance" : delta > 0 ? `Add ${delta.toLocaleString()} · set to ${n.toLocaleString()}` : `Remove ${(-delta).toLocaleString()} · set to ${n.toLocaleString()}`}
              </button>
              {msg && <p role="status" className={cn("text-sm", msg.ok ? "text-emerald-300" : "text-red-400")}>{msg.text}</p>}
              <p className="text-xs text-neutral-500">Type the balance they should have. Added tokens never expire; removing takes the soonest-expiring first.</p>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
