"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { PersonaDetail } from "@/components/marketplace/persona-detail";
import type { PublicListing } from "@/lib/marketplace/view";

const EYE = (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** The eye icon for the editor's "Preview listing" button. */
export const PreviewEyeIcon = () => EYE;

/**
 * The listing editor's "Preview listing" pop-up: her real listing page (PersonaDetail in preview mode) drawn from the
 * editor's current values, saved or not, inside a window with her address, a note that only you see it, Publish and
 * Close. Phones get it full screen with "Back to editor" and Publish along the bottom. Escape or the backdrop closes it.
 */
export function ListingPreviewDialog({
  listing,
  path,
  publishLabel,
  canPublish,
  publishHint,
  onPublish,
  onClose,
}: {
  listing: PublicListing;
  /** Her address as it will be, e.g. /marketplace/ava-monroe. */
  path: string;
  publishLabel: string;
  canPublish: boolean;
  /** Why Publish is off (shown beside it), e.g. "Save your changes first." */
  publishHint?: string;
  onPublish: () => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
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

  const address = (
    <span className="inline-flex min-w-0 items-center gap-1.5 overflow-hidden rounded-full border border-neutral-800 bg-neutral-900 px-3 py-1.5 text-[11px] whitespace-nowrap text-neutral-400 sm:text-[13px]">
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3 w-3 shrink-0 fill-none stroke-current" strokeWidth="2.2">
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </svg>
      <span className="truncate">
        modelspawn.com{path.replace(/[^/]+$/, "")}
        <b className="font-semibold text-neutral-200">{path.split("/").pop()}</b>
      </span>
    </span>
  );
  const publish = (className: string) => (
    <Button type="button" className={className} disabled={!canPublish} title={canPublish ? undefined : publishHint} onClick={onPublish}>
      {publishLabel}
    </Button>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm sm:p-7"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview of ${listing.name || "her"} listing`}
        className="flex h-full w-full flex-col overflow-hidden bg-neutral-950 sm:max-w-[1240px] sm:rounded-[22px] sm:border sm:border-neutral-800 sm:shadow-[0_40px_120px_-20px_rgb(0_0_0/0.9)]"
      >
        <div className="flex items-center gap-2.5 border-b border-neutral-800 px-3 py-3 sm:gap-3.5 sm:pr-3.5 sm:pl-[18px]">
          <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-brand-400">{EYE}Preview</span>
          <span className="flex min-w-0 flex-1 sm:flex-initial">{address}</span>
          {/* The note, or (when Publish is off) why. */}
          {!canPublish && publishHint ? (
            <span className="hidden min-w-0 flex-1 truncate text-right text-xs text-neutral-400 sm:block">{publishHint}</span>
          ) : (
            <span className="hidden min-w-0 flex-1 truncate text-[13px] text-neutral-500 lg:block">Only you can see this. It includes your unsaved changes.</span>
          )}
          {publish("hidden shrink-0 sm:inline-flex")}
          <button
            ref={closeRef}
            type="button"
            aria-label="Close preview"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-neutral-700 bg-neutral-900 text-neutral-100 transition-colors hover:border-neutral-500 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] fill-none stroke-current" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-10 sm:px-8 sm:pt-8 lg:px-12">
          <div className="mx-auto max-w-6xl">
            <PersonaDetail listing={listing} likes={{ likes: 0, liked: false }} stat={{ views: 0, likes: 0, rank: null }} isAdmin={false} signedIn preview />
          </div>
        </div>
        <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-neutral-800 bg-neutral-900 px-3 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:hidden">
          <Button type="button" variant="outline" className="h-12" onClick={onClose}>
            Back to editor
          </Button>
          {publish("h-12")}
          {!canPublish && publishHint && <p className="col-span-2 text-center text-xs text-neutral-400">{publishHint}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
