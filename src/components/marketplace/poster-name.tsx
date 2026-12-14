"use client";

import { useLayoutEffect, useRef } from "react";
import { splitName } from "@/lib/marketplace/slug";

/**
 * A poster-style name that never spills out of its box: the first name on line 1, the rest (her last name) on line 2.
 * Each line stays on one line and shrinks only as far as it needs to fit. A one-word name renders as before.
 */
export function PosterName({ name }: { name: string }) {
  const [first, rest] = splitName(name);
  const box = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !rest) return;
    const fit = () => {
      const width = el.clientWidth;
      if (!width) return;
      el.querySelectorAll<HTMLElement>("[data-line]").forEach((line) => {
        const text = line.firstElementChild as HTMLElement;
        // Text width isn't exactly proportional to font size (hinting, rounding), so correct a few times.
        let size = 1;
        line.style.fontSize = "1em";
        for (let i = 0; i < 4 && text.offsetWidth > width && size > 0.3; i++) {
          size = Math.max(0.3, size * (width / text.offsetWidth) * 0.98);
          line.style.fontSize = `${size}em`;
        }
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // The poster font may arrive after the first paint; measure again once it has.
    document.fonts?.ready.then(fit).catch(() => {});
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [first, rest]);

  if (!rest) return <>{name}</>;
  return (
    <span ref={box} className="block w-full">
      <span data-line className="block whitespace-nowrap">
        <span className="inline-block">{first}</span>
      </span>
      <span data-line className="mt-[0.08em] block whitespace-nowrap">
        <span className="inline-block">{rest}</span>
      </span>
    </span>
  );
}
