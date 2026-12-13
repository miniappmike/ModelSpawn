"use client";

import type { BlastRow, CrmEmailRow } from "@/lib/crm/data";
import { cn } from "@/lib/utils";
import { ago } from "./ui";

const STATUS: Record<string, string> = {
  sent: "bg-neutral-800 text-neutral-300",
  opened: "bg-emerald-400/15 text-emerald-300",
  failed: "bg-red-500/15 text-red-300",
  queued: "bg-amber-400/15 text-amber-300",
  sending: "bg-amber-400/15 text-amber-300",
};

/** Every email the CRM sent, newest first, with New Drop blasts summarised at the top. */
export function Sent({ emails, blasts }: { emails: CrmEmailRow[]; blasts: BlastRow[] }) {
  const sentBlasts = blasts.filter((b) => b.status !== "draft");
  return (
    <div className="flex flex-col gap-6">
      {sentBlasts.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">New Drop blasts</h3>
          <ul className="flex flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
            {sentBlasts.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-neutral-800 px-4 py-3 text-sm last:border-b-0">
                <span className="min-w-0 flex-1 truncate font-semibold text-neutral-100">Meet {b.name ?? "her"}! - New Drop</span>
                <span className="text-neutral-400">
                  {b.sent_count} of {b.total} sent{b.failed_count ? ` · ${b.failed_count} failed` : ""}
                </span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", b.status === "sent" ? STATUS.sent : STATUS.sending)}>{b.status === "sent" ? "Done" : "Sending"}</span>
                <span className="w-24 text-right text-xs text-neutral-500">{ago(b.sent_at ?? b.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">Emails</h3>
        {emails.length === 0 ? (
          <p className="text-sm text-neutral-500">Nothing sent yet.</p>
        ) : (
          <ul className="flex flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
            {emails.map((e) => {
              const s = e.status === "sent" && e.opened_at ? "opened" : e.status;
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-neutral-800 px-4 py-3 text-sm last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-neutral-100">{e.subject}</div>
                    <div className="truncate text-[13px] text-neutral-500" title={e.error ?? undefined}>
                      {e.to_email}
                      {e.kind === "test" ? " · test" : ""}
                      {e.error ? ` · ${e.error}` : ""}
                    </div>
                  </div>
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", STATUS[s] ?? STATUS.sent)}>{s}</span>
                  <span className="w-24 text-right text-xs text-neutral-500">{ago(e.sent_at ?? e.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
