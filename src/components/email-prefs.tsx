"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { saveEmailPrefs } from "@/app/(app)/settings/account-actions";
import { cn } from "@/lib/utils";

export interface EmailPrefsValue {
  drops: boolean;
  tips: boolean;
  unsubscribed: boolean;
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-45",
        on ? "bg-brand-500" : "bg-neutral-700",
      )}
    >
      <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[22px]" : "translate-x-0.5")} />
    </button>
  );
}

/** Settings → Emails: New Drop emails and tips on or off, and Resubscribe after using an email's unsubscribe link. */
export function EmailPrefs({ value }: { value: EmailPrefsValue }) {
  const router = useRouter();
  const [v, setV] = useState(value.unsubscribed ? { drops: false, tips: false } : { drops: value.drops, tips: value.tips });
  const [unsub, setUnsub] = useState(value.unsubscribed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(next: { drops: boolean; tips: boolean }) {
    const prev = v;
    setV(next);
    setBusy(true);
    setError("");
    const r = await saveEmailPrefs(next);
    setBusy(false);
    if (!r.ok) {
      setV(prev);
      return setError(r.error);
    }
    setUnsub(!next.drops && !next.tips);
    router.refresh();
  }

  const rows = [
    { key: "drops" as const, title: "New Drop and Price Drop emails", text: "When a new one-of-one model is listed on the Marketplace, or the price of one you viewed drops." },
    { key: "tips" as const, title: "Tips and updates", text: "Getting-started tips, check-ins and what's new." },
  ];
  return (
    <section id="emails" className="panel flex scroll-mt-28 flex-col gap-4 p-5" aria-labelledby="emails-title">
      <div>
        <h2 id="emails-title" className="font-display text-lg font-bold text-neutral-50">Emails</h2>
        <p className="text-sm text-neutral-400">Choose what ModelSpawn emails you about.</p>
      </div>
      {unsub && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-500/40 bg-brand-500/5 p-4 text-sm">
          <p className="max-w-sm text-neutral-300">You&apos;re unsubscribed, so you won&apos;t get New Drop emails or tips.</p>
          <Button size="sm" onClick={() => save({ drops: true, tips: true })} disabled={busy}>
            {busy ? "Resubscribing…" : "Resubscribe"}
          </Button>
        </div>
      )}
      <ul className="flex flex-col divide-y divide-neutral-800 rounded-xl border border-neutral-800">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-neutral-100">{r.title}</div>
              <div className="text-[13px] text-neutral-400">{r.text}</div>
            </div>
            <Switch label={r.title} on={v[r.key]} disabled={busy} onChange={(on) => save({ ...v, [r.key]: on })} />
          </li>
        ))}
        <li className="flex items-center justify-between gap-4 px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-neutral-100">Account emails</div>
            <div className="text-[13px] text-neutral-400">Sign-in links, receipts and security notices. Always on.</div>
          </div>
          <span className="text-xs font-semibold text-neutral-500">Always on</span>
        </li>
      </ul>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </section>
  );
}
