"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setAccountType } from "@/app/(app)/admin/actions";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, type AccountType } from "@/lib/account-type";
import { cn } from "@/lib/utils";

/** Small "Beta" tag beside a person's email in Admin. */
export function BetaBadge({ className }: { className?: string }) {
  return (
    <span title="Beta Tester: no character limit" className={cn("rounded-full bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-200 ring-1 ring-purple-400/60", className)}>
      Beta
    </span>
  );
}

/** Admin → People: switches someone between Standard and Beta Tester (no character limit). Admins are always unlimited. */
export function AccountTypeSwitch({ user }: { user: { id: string; email: string | null; accountType?: AccountType; is_admin: boolean } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const value = user.accountType ?? "standard";
  return (
    <select
      aria-label={`Account type for ${user.email ?? user.id}`}
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as AccountType;
        const who = user.email ?? "this user";
        const what = next === "beta_tester" ? "Beta Tester (unlimited characters)" : "Standard (their plan's character limit)";
        if (!window.confirm(`Make ${who} a ${what}?`)) return;
        start(async () => {
          const r = await setAccountType({ userId: user.id, accountType: next });
          if (!r.ok) window.alert(r.error);
          router.refresh();
        });
      }}
      className={cn("h-8 rounded-md border bg-neutral-950/60 px-2 text-xs", value === "beta_tester" ? "border-purple-400/70 bg-purple-500/15 text-purple-100" : "border-neutral-700")}
    >
      {ACCOUNT_TYPES.map((t) => (
        <option key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</option>
      ))}
    </select>
  );
}
