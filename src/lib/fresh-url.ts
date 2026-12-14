"use client";

import { freshSignedUrls } from "@/app/(app)/signed-url-actions";
import { parseSignedUrl, signedUrlSecondsLeft } from "@/lib/signed-url";

/** Re-signed links are reused while they have this long left. */
const REUSE_SECONDS = 5 * 60;
/** Thumbnails that fail together are signed again in one call after this pause. */
const BATCH_MS = 40;

// Old link → its newest re-signed copy, for pictures shown on the page.
const shownCache = new Map<string, string>();
let queue: { url: string; done: (u: string | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function usable(u: string | undefined): u is string {
  if (!u) return false;
  const left = signedUrlSecondsLeft(u);
  return left === null || left > REUSE_SECONDS;
}

/** A working copy of a signed storage link for showing a picture, or null when it can't be signed again. */
export function freshViewUrl(url: string): Promise<string | null> {
  if (!parseSignedUrl(url)) return Promise.resolve(null);
  const hit = shownCache.get(url);
  if (usable(hit)) return Promise.resolve(hit);
  return new Promise((done) => {
    queue.push({ url, done });
    timer ??= setTimeout(flush, BATCH_MS);
  });
}

async function flush() {
  const batch = queue;
  queue = [];
  timer = null;
  const urls = [...new Set(batch.map((b) => b.url))];
  let fresh: (string | null)[] = [];
  try {
    fresh = await freshSignedUrls(urls);
  } catch {
    // Offline or signed out: leave the pictures as they are.
  }
  const got = new Map(urls.map((u, i) => [u, fresh[i] ?? null]));
  for (const [u, f] of got) if (f) shownCache.set(u, f);
  for (const b of batch) b.done(got.get(b.url) ?? null);
}

/**
 * The address to save a file from, signed at the moment of the click so it never has run out. Signed as a download, so
 * if the browser ends up opening it, the file is saved rather than shown. Other addresses come back unchanged.
 */
export async function freshDownloadUrl(url: string): Promise<string> {
  if (!parseSignedUrl(url)) return url;
  try {
    const [fresh] = await freshSignedUrls([url], true);
    return fresh ?? url;
  } catch {
    return url;
  }
}
