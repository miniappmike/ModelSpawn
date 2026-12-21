"use client";

import { waitOrWake } from "@/lib/pending-generations";

/**
 * Waits for a long server call that a phone may cut off (Safari in the background, the app switched, the page
 * suspended). If the call never answers, or fails on the way back, `recover` asks the server whether the work got
 * done anyway (it saves what it made), first when the page is back in view and then every so often.
 * Resolves with the call's answer or the recovered one; rejects only when neither comes before `timeoutMs`.
 */
export function awaitOrRecover<T>(
  call: Promise<T>,
  recover: () => Promise<T | null>,
  o: {
    firstCheckMs?: number;
    everyMs?: number;
    timeoutMs?: number;
    /** Stop pressed: rejects at once with an AbortError instead of waiting for the call or a recovery. */
    signal?: AbortSignal;
    /**
     * When the call failed while the page stayed in view (the server gave up, so nothing more will be saved), how long
     * to keep looking in History before giving up, instead of the whole `timeoutMs`.
     */
    afterFailMs?: number;
    /** Longest wait for one look in History, so a stuck check can't hold the wait past `timeoutMs`. */
    recoverMs?: number;
  } = {},
): Promise<T> {
  const { firstCheckMs = 45_000, everyMs = 10_000, timeoutMs = 4 * 60_000, signal, afterFailMs, recoverMs = 20_000 } = o;
  const started = Date.now();
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let callFailed: unknown = null;
    let failedAt = 0;
    let wasHidden = document.visibilityState === "hidden";
    // Wakes the loop early: the call failed (no reason to keep waiting before looking), or the wait is over.
    let kick: () => void = () => {};
    const finish = () => {
      settled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      signal?.removeEventListener("abort", onAbort);
      kick();
    };
    const done = (v: T) => {
      if (settled) return;
      finish();
      resolve(v);
    };
    const onAbort = () => {
      if (settled) return;
      finish();
      reject(new DOMException("Stopped.", "AbortError"));
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") wasHidden = true;
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (signal?.aborted) {
      call.catch(() => {});
      return onAbort();
    }
    signal?.addEventListener("abort", onAbort);

    call.then(done, (e) => {
      callFailed = e ?? new Error("The request failed.");
      failedAt = Date.now();
      kick();
    });

    void (async () => {
      const givenUp = () => afterFailMs !== undefined && !!callFailed && !wasHidden && Date.now() - failedAt > afterFailMs;
      while (!settled && Date.now() - started < timeoutMs && !givenUp()) {
        const wait = callFailed || wasHidden ? everyMs : Math.max(1000, firstCheckMs - (Date.now() - started));
        await Promise.race([waitOrWake(wait), new Promise<void>((r) => (kick = r))]);
        if (settled) return;
        // Only look once it could plausibly be stuck: the page was away, the call failed, or it is taking long.
        if (!wasHidden && !callFailed && Date.now() - started < firstCheckMs) continue;
        try {
          const got = await Promise.race([recover(), new Promise<null>((r) => setTimeout(() => r(null), recoverMs))]);
          if (settled) return;
          if (got !== null) return done(got);
        } catch {
          // Couldn't reach the server either; try again.
        }
      }
      if (!settled) {
        finish();
        reject(callFailed ?? new Error("This is taking too long. Check History in a minute; it may still finish."));
      }
    })();
  });
}
