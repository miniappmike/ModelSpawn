"use client";

import { useEffect } from "react";
import { freshViewUrl } from "@/lib/fresh-url";
import { parseSignedUrl } from "@/lib/signed-url";

/**
 * Pictures from storage are shown through signed links that run out an hour after the page (or pop-up) loaded them.
 * When any picture on the page fails to load, this signs its link again and swaps it in, once per address, so a page
 * left open still shows its pictures (and the full-screen viewer still opens them). Looks change nowhere.
 */
export function StaleImageRefresher() {
  useEffect(() => {
    const tried = new WeakMap<HTMLImageElement, Set<string>>();
    const onError = (e: Event) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const src = img.currentSrc || img.src;
      if (!src || !parseSignedUrl(src)) return;
      const seen = tried.get(img) ?? new Set<string>();
      if (seen.has(src)) return;
      seen.add(src);
      tried.set(img, seen);
      void freshViewUrl(src).then((fresh) => {
        // Only if the picture still shows the same address (React may have moved it on meanwhile).
        if (!fresh || (img.currentSrc || img.src) !== src) return;
        seen.add(fresh);
        if (img.srcset) img.removeAttribute("srcset");
        img.src = fresh;
      });
    };
    // Image errors don't bubble, so they are caught on the way down.
    window.addEventListener("error", onError, true);
    return () => window.removeEventListener("error", onError, true);
  }, []);
  return null;
}
