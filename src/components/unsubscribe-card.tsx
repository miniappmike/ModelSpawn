"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { resubscribeWithToken, unsubscribeWithToken } from "@/app/(public)/unsubscribe/actions";

/**
 * Unsubscribes as soon as the page opens in a browser. It happens here rather than on the server so that link checkers
 * in email apps, which load links without running the page, don't unsubscribe anyone by accident.
 */
export function UnsubscribeCard({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "out" | "in" | "error">(token ? "working" : "error");
  const [error, setError] = useState(token ? "" : "This unsubscribe link is missing a piece. Open it again from the email.");
  const [busy, setBusy] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    unsubscribeWithToken(token).then((r) => {
      if (r.ok) setState("out");
      else {
        setState("error");
        setError(r.error);
      }
    });
  }, [token]);

  async function resubscribe() {
    setBusy(true);
    const r = await resubscribeWithToken(token);
    setBusy(false);
    if (r.ok) setState("in");
    else setError(r.error);
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900/80 p-7 text-center shadow-[0_20px_60px_-30px_rgb(0_0_0/0.9)] sm:p-9">
      <div className="flex justify-center">
        <Logo />
      </div>
      {state === "working" && <p className="mt-8 text-sm text-neutral-400">Unsubscribing you…</p>}
      {state === "out" && (
        <>
          <div className="mx-auto mt-7 flex size-12 items-center justify-center rounded-full bg-brand-500/15 text-brand-300 ring-1 ring-brand-500/40">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6h16v12H4z" />
              <path d="m4 7 8 6 8-6" />
              <path d="M3 3l18 18" />
            </svg>
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-neutral-50">You&apos;ve been unsubscribed</h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-400">
            You won&apos;t get New Drop emails or tips from ModelSpawn anymore. Emails about your account, like sign-in links and receipts, still arrive.
          </p>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <div className="mt-6 flex flex-col gap-2">
            <Button variant="secondary" onClick={resubscribe} disabled={busy}>
              {busy ? "Resubscribing…" : "Resubscribe"}
            </Button>
            <Button asChild variant="ghost">
              <Link href="/">Back to ModelSpawn</Link>
            </Button>
          </div>
          <p className="mt-5 text-xs text-neutral-500">Changed your mind later? Turn emails back on in Settings → Emails.</p>
        </>
      )}
      {state === "in" && (
        <>
          <h1 className="mt-8 font-display text-2xl font-extrabold tracking-tight text-neutral-50">You&apos;re back on the list</h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-400">You&apos;ll hear about new Marketplace drops and tips again.</p>
          <Button asChild className="mt-6 w-full">
            <Link href="/">Back to ModelSpawn</Link>
          </Button>
        </>
      )}
      {state === "error" && (
        <>
          <h1 className="mt-8 font-display text-2xl font-extrabold tracking-tight text-neutral-50">That link didn&apos;t work</h1>
          <p className="mt-2 text-sm leading-relaxed text-neutral-400">{error}</p>
          <p className="mt-2 text-sm text-neutral-400">You can also turn emails off in Settings → Emails.</p>
          <Button asChild variant="secondary" className="mt-6 w-full">
            <Link href="/settings/api-keys#emails">Open Settings</Link>
          </Button>
        </>
      )}
    </div>
  );
}
