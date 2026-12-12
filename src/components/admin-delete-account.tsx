"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { deleteUserAccount } from "@/app/(app)/admin/actions";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const TrashIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("fill-none stroke-current", className)} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
  </svg>
);

/**
 * Admin → People: deletes someone's account for good, after typing their email. `variant="icon"` is the small bin in
 * the list; "button" is the red button on their page (which goes back to People afterwards). Not shown for admins.
 */
export function DeleteAccountButton({ user, variant = "icon", afterHref }: { user: { id: string; email: string | null }; variant?: "icon" | "button"; afterHref?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const target = user.email ?? user.id;
  const matches = typed.trim().toLowerCase() === target.toLowerCase();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pending]);

  const show = () => {
    setTyped("");
    setError(undefined);
    setOpen(true);
  };
  const run = () => {
    if (!matches || pending) return;
    start(async () => {
      const r = await deleteUserAccount({ userId: user.id, confirmEmail: typed });
      if (!r.ok) return setError(r.error);
      setOpen(false);
      if (afterHref) router.push(afterHref);
      router.refresh();
    });
  };

  return (
    <>
      {variant === "icon" ? (
        <button type="button" onClick={show} title={`Delete ${target}`} aria-label={`Delete account ${target}`} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-red-300/80 ring-1 ring-red-400/25 hover:bg-red-500/10 hover:text-red-300 sm:h-8 sm:w-8 sm:rounded-md sm:text-neutral-500 sm:ring-0">
          <TrashIcon className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
        </button>
      ) : (
        <button type="button" onClick={show} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-red-500/10 px-3 text-sm sm:h-9 sm:w-auto font-semibold text-red-300 ring-1 ring-red-400/40 hover:bg-red-500/20">
          <TrashIcon className="h-4 w-4" />
          Delete account
        </button>
      )}
      {open && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && !pending && setOpen(false)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby={`del-${user.id}`} className="w-full max-w-md animate-pop-in rounded-t-2xl border border-red-500/30 bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-2xl">
            <h3 id={`del-${user.id}`} className="font-display text-lg font-bold text-neutral-50">Delete this account?</h3>
            <p className="mt-1 break-all text-sm font-semibold text-red-300">{target}</p>
            <p className="mt-3 text-sm text-neutral-300">
              This can&apos;t be undone. Their login, characters, images, history, settings, keys and tokens are deleted. Their orders and marketplace sales are kept without their name.
            </p>
            <form
              className="mt-4 flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
            >
              <label htmlFor={`del-in-${user.id}`} className="text-xs text-neutral-400">Type <span className="font-semibold text-neutral-200">{target}</span> to confirm</label>
              <Input id={`del-in-${user.id}`} ref={input} type="email" inputMode="email" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-12 text-base sm:h-10 sm:text-sm" />
              {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
              {/* Phones: Delete on top, both full width and 48px tall; side by side from sm. */}
              <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row">
                <button type="button" disabled={pending} onClick={() => setOpen(false)} className="h-12 rounded-lg bg-neutral-800 px-3 text-sm sm:h-10 sm:flex-1 font-semibold text-neutral-200 hover:bg-neutral-700 disabled:opacity-40">Cancel</button>
                <button type="submit" disabled={!matches || pending} className="h-12 rounded-lg bg-red-500 px-3 text-sm sm:h-10 sm:flex-1 font-semibold text-white hover:bg-red-400 disabled:opacity-40">
                  {pending ? "Deleting…" : "Delete forever"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
