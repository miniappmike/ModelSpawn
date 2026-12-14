"use client";

import { saveImage } from "@/lib/download";

/** A Download link that saves the image where the person is, instead of opening it as a page (see `saveImage`). */
export function DownloadLink({
  href,
  children,
  className,
  name,
  onFailed,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  name?: string;
  /** Called when the file couldn't be downloaded (for example it was deleted). */
  onFailed?: () => void;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        void saveImage(href, name).then((ok) => {
          if (!ok) onFailed?.();
        });
      }}
    >
      {children}
    </a>
  );
}
