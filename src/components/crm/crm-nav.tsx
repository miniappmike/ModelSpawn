"use client";

import Link from "next/link";
import { useState } from "react";
import type { Signature } from "@/lib/crm/email-html";
import { cn } from "@/lib/utils";
import { SignatureDialog } from "./signature";
import { CRM_VIEWS, type CrmView } from "@/lib/crm/views";

export function CrmNav({ view, open, signature, appUrl, status }: { view: CrmView; open: number; signature: Signature; appUrl: string; status: { gmail: boolean; resend: boolean } }) {
  const [sig, setSig] = useState(false);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <nav aria-label="CRM sections" className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {CRM_VIEWS.map((v) => (
          <Link
            key={v.id}
            href={`/admin?tab=crm&view=${v.id}`}
            aria-current={v.id === view ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
              v.id === view ? "bg-neutral-100 text-neutral-950" : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100",
            )}
          >
            {v.label}
            {v.id === "followups" && open > 0 && <span className={cn("rounded-full px-1.5 text-[11px]", v.id === view ? "bg-brand-500 text-white" : "bg-brand-500/20 text-brand-200")}>{open}</span>}
          </Link>
        ))}
      </nav>
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1.5 text-xs text-neutral-500" title={status.gmail ? "Follow-ups send from the ModelSpawn Gmail" : status.resend ? "Follow-ups and blasts send through Resend; replies go to the Gmail" : "Add RESEND_API_KEY and EMAIL_BLAST_FROM in Vercel"}>
          <span className={cn("size-2 rounded-full", status.gmail || status.resend ? "bg-emerald-400" : "bg-amber-400")} />
          {status.gmail ? (status.resend ? "Gmail + Resend connected" : "Gmail connected") : status.resend ? "Resend connected" : "Email isn't connected"}
        </span>
        <button type="button" onClick={() => setSig(true)} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm font-semibold text-neutral-200 hover:border-neutral-500">
          Signature
        </button>
      </div>
      {sig && <SignatureDialog open onClose={() => setSig(false)} signature={signature} appUrl={appUrl} />}
    </div>
  );
}
