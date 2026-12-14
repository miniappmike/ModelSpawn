"use client";

import { viewImage } from "@/lib/panel-events";

/**
 * Opens one picture of a set in the full-screen viewer; the arrow keys (and the viewer's own arrows) then step through
 * the rest of the set. For server pages, which can't call viewImage themselves.
 */
export function ViewGalleryButton({ images, index, label, className, children }: { images: { url: string; title: string }[]; index: number; label: string; className?: string; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} className={className} onClick={() => viewImage({ ...images[index], gallery: images })}>
      {children}
    </button>
  );
}
