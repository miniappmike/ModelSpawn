"use client";

import { viewImage } from "@/lib/panel-events";

/**
 * An uploaded photo you can click to see full size in the site's viewer, as Inject's targets do. With `gallery` (every
 * photo in the box) the arrow keys or a swipe step through them. The click never reaches the upload box around it.
 */
export function ViewPhoto({ url, title, gallery, className = "", children }: {
  url: string;
  title: string;
  gallery?: { url: string; title: string }[];
  /** The button's own classes: it takes the picture's size and corners. */
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={`View ${title} full size`}
      onClick={(e) => {
        e.stopPropagation();
        viewImage({ url, title, gallery });
      }}
      className={`block cursor-zoom-in transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${className}`}
    >
      {children}
    </button>
  );
}
