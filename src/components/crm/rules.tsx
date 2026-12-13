"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CrmRuleRow, CrmTemplate } from "@/lib/crm/data";
import { saveRule } from "@/app/(app)/admin/crm-actions";
import { Switch, selectClass } from "./ui";

/** Alert rules: each one adds people to Follow-ups when it matches. They never email anyone by themselves. */
export function Rules({ rules, templates }: { rules: CrmRuleRow[]; templates: CrmTemplate[] }) {
  const router = useRouter();
  const [state, setState] = useState(rules);
  const [error, setError] = useState("");

  async function update(kind: string, patch: Partial<CrmRuleRow>) {
    const prev = state;
    const next = state.map((r) => (r.kind === kind ? { ...r, ...patch } : r));
    setState(next);
    setError("");
    const r = next.find((x) => x.kind === kind)!;
    const res = await saveRule({ kind, enabled: r.enabled, templateId: r.template_id });
    if (!res.ok) {
      setState(prev);
      setError(res.error);
    } else router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-neutral-400">Rules check everyone once a day and when you open the CRM. A match adds them to Follow-ups with the template ready; nothing sends until you press Send.</p>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <ul className="flex flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        {state.map((r) => (
          <li key={r.kind} className="flex flex-col gap-3 border-b border-neutral-800 px-4 py-4 last:border-b-0 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-neutral-100">{r.label}</div>
              <div className="text-[13px] text-neutral-500">
                Adds a follow-up {r.when} · {r.queued30d} in the last 30 days
              </div>
            </div>
            <select className={`${selectClass} sm:w-52`} value={r.template_id ?? ""} onChange={(e) => update(r.kind, { template_id: e.target.value || null })} aria-label={`Template for ${r.label}`}>
              <option value="">No template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <Switch label={r.label} on={r.enabled} onChange={(on) => update(r.kind, { enabled: on })} />
          </li>
        ))}
      </ul>
    </div>
  );
}
