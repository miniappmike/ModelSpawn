"use client";

import { TrashIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";

/**
 * Clear targets, as on Inject: empties every photo box of the tool after one check. A labelled button on desktop, a
 * trash icon on phones (and everywhere with `iconOnly`, for narrow boxes). Nothing shows while there are no photos.
 */
export function ClearTargets({ count, results = false, disabled, iconOnly = false, onClear }: {
  /** How many photos are loaded. */
  count: number;
  /** What was made from the photos is on the page and goes with them, so the check says so. */
  results?: boolean;
  disabled?: boolean;
  iconOnly?: boolean;
  onClear: () => void;
}) {
  if (!count) return null;
  const clear = () => {
    const what = count === 1 ? "the photo" : `all ${count} photos`;
    if (window.confirm(results ? `Remove ${what} and the results made from ${count === 1 ? "it" : "them"} on this page?` : `Remove ${what}?`)) onClear();
  };
  return (
    // The negative margin keeps the heading row's height, so nothing jumps when the first photo is added.
    <div className="-my-1.5 shrink-0">
      <button type="button" aria-label="Clear targets" title="Clear targets" disabled={disabled} onClick={clear} className={`flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-neutral-100 ring-1 ring-white/15 active:scale-95 disabled:opacity-50 ${iconOnly ? "" : "sm:hidden"}`}>
        <TrashIcon className="h-[18px] w-[18px]" />
      </button>
      {!iconOnly && (
        <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={clear} className="gap-1.5 max-sm:hidden">
          <TrashIcon className="h-4 w-4" /> Clear targets
        </Button>
      )}
    </div>
  );
}
