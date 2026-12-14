"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { LIBRARY_REFRESHED_EVENT, LIBRARY_REFRESH_EVENT, type LibraryRefreshed } from "@/lib/panel-events";
import { cn } from "@/lib/utils";

/** How long "2 new" / "Up to date" stays beside the button. */
const NOTE_MS = 5000;

/**
 * The small refresh icon on the Library's tab line: loads the grid's first page again, so images finished on another
 * device (or in another tab) show up without reloading the page. The grid marks the new ones.
 */
export function LibraryRefresh() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const on = (e: Event) => {
      const r = (e as CustomEvent<LibraryRefreshed>).detail;
      setBusy(false);
      setNote(!r.ok ? "Couldn't refresh" : r.newCount ? `${r.newCount} new` : "Up to date");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setNote(null), NOTE_MS);
    };
    window.addEventListener(LIBRARY_REFRESHED_EVENT, on);
    return () => {
      window.removeEventListener(LIBRARY_REFRESHED_EVENT, on);
      clearTimeout(timer.current);
    };
  }, []);

  const refresh = () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    window.dispatchEvent(new Event(LIBRARY_REFRESH_EVENT));
  };

  return (
    <div className="ml-auto flex items-center gap-2 self-center pb-1">
      <span role="status" aria-live="polite" className={cn("text-xs font-semibold", note?.endsWith("new") ? "text-brand-200" : "text-neutral-400")}>
        {note}
      </span>
      <button
        type="button"
        onClick={refresh}
        disabled={busy}
        aria-label="Refresh images"
        title="Load images finished on your other devices"
        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 disabled:opacity-60"
      >
        <RotateCw className={cn("size-[15px]", busy && "animate-spin")} strokeWidth={2.2} aria-hidden />
        <span className="max-sm:hidden">{busy ? "Refreshing" : "Refresh"}</span>
      </button>
    </div>
  );
}
