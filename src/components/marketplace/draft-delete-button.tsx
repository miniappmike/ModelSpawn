"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { discardDraft, discardListingChanges } from "@/app/(app)/characters/[id]/listing-actions";
import { TrashIcon } from "@/components/icons";

/**
 * Admins, Drafts tab: deletes a draft after a confirm. A draft that was never published is removed (her character stays);
 * a live listing's unpublished edits are thrown away (her live listing stays as shoppers see it).
 */
export function DraftDeleteButton({ id, name, kind }: { id: string; name: string; kind: "draft" | "changes" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const edits = kind === "changes";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pending]);

  const confirm = () =>
    start(async () => {
      const r = await (edits ? discardListingChanges(id) : discardDraft(id));
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
        aria-label={edits ? `Discard ${name}'s unpublished edits` : `Delete ${name}'s draft`}
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-800 px-3 text-xs font-semibold text-neutral-400 transition-colors hover:border-neutral-600 hover:text-neutral-200"
      >
        <TrashIcon className="h-3.5 w-3.5" />
        Delete
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && !pending && setOpen(false)}>
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={`draft-del-${id}`}
              className="w-full max-w-md animate-pop-in rounded-t-2xl border border-white/10 bg-neutral-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-2xl sm:rounded-2xl"
            >
              <span aria-hidden="true" className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-500/15 text-brand-400">
                <TrashIcon className="h-5 w-5" />
              </span>
              <h3 id={`draft-del-${id}`} className="font-display text-lg font-bold text-neutral-50">
                {edits ? `Discard ${name}'s unpublished edits?` : `Delete ${name}'s draft listing?`}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-300">
                {edits ? (
                  <>
                    <span className="font-semibold text-neutral-100">Her live listing stays</span> exactly as shoppers see it now. Only the edits you saved and didn&apos;t publish are thrown away.
                  </>
                ) : (
                  <>
                    The draft listing is removed. <span className="font-semibold text-neutral-100">Her character stays</span> on your Characters page with all her pictures, and you can list her again any time.
                  </>
                )}
              </p>
              {error && (
                <p role="alert" className="mt-3 text-sm text-red-400">
                  {error}
                </p>
              )}
              {/* Centered; on phones Delete sits on top and both are full width. */}
              <div className="mt-5 flex flex-col-reverse justify-center gap-2 sm:flex-row">
                <button type="button" disabled={pending} onClick={() => setOpen(false)} className="h-12 rounded-xl border border-neutral-700 px-5 text-sm font-semibold text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 sm:h-10">
                  Cancel
                </button>
                <button type="button" disabled={pending} onClick={confirm} className="h-12 rounded-xl bg-brand-600 px-5 text-sm font-bold text-white hover:bg-brand-500 disabled:opacity-40 sm:h-10">
                  {pending ? (edits ? "Discarding…" : "Deleting…") : edits ? "Discard edits" : "Delete draft"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
