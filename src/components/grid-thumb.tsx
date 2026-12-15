"use client";

import { useState, type ImgHTMLAttributes } from "react";

/**
 * A grid tile's picture: the small copy when there is one (a few dozen KB instead of a 2 to 4 MB original), falling
 * back to the full image if the small copy is missing or fails. Looks the same; the full-screen viewer keeps the
 * full-size file.
 */
export function GridThumb({ thumb, full, ...rest }: { thumb?: string | null; full: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, "src">) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = thumb && failed !== thumb ? thumb : full;
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img {...rest} src={src} decoding="async" onError={(e) => (src === thumb ? setFailed(thumb) : rest.onError?.(e))} />;
}
