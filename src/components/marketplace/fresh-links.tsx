"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Marketplace pictures are private storage links that stop working an hour after the page was made. A page left open
 * longer (a background tab) showed blank slides. This asks the server for fresh links, keeping what's on screen:
 * - when the page comes back into view (or every minute while in view) once the links are close to running out;
 * - straight away when a picture fails to load (`linkFailed()`), at most once a minute so a truly broken picture
 *   can't loop.
 */
const FAILED_EVENT = "market:link-failed";
/** Ask again a little before the hour so a lazy picture never meets an expired link. */
export const REFRESH_AFTER_MS = 45 * 60 * 1000;
const RETRY_GAP_MS = 60 * 1000;

/** Call from an <img> or <video> onError on a page that renders <FreshLinks />. */
export function linkFailed() {
  window.dispatchEvent(new Event(FAILED_EVENT));
}

/** True when links made at `signedAt` should be swapped for new ones. */
export function linksStale(signedAt: number, now: number) {
  return now - signedAt >= REFRESH_AFTER_MS;
}

export function FreshLinks() {
  const router = useRouter();
  // When the links on screen were made: this page's first render, then each refresh we ask for.
  const signedAt = useRef(0);
  const lastAsk = useRef(0);

  useEffect(() => {
    signedAt.current = Date.now();
    function refresh() {
      const now = Date.now();
      if (now - lastAsk.current < RETRY_GAP_MS) return;
      lastAsk.current = now;
      signedAt.current = now;
      router.refresh();
    }
    function check() {
      if (document.visibilityState === "visible" && linksStale(signedAt.current, Date.now())) refresh();
    }
    const timer = window.setInterval(check, 60 * 1000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener(FAILED_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener(FAILED_EVENT, refresh);
    };
  }, [router]);

  return null;
}
