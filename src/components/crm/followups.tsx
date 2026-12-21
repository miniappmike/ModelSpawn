"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { Signature } from "@/lib/crm/email-html";
import type { CrmPerson } from "@/lib/crm/people";
import type { CrmFollowup, CrmTemplate } from "@/lib/crm/data";
import { addFollowup, finishFollowup, getPersonHistory, saveNote, snoozeFollowup } from "@/app/(app)/admin/crm-actions";
import { cn } from "@/lib/utils";
import { priceLabel } from "@/lib/crm/flyer";
import { Compose } from "./compose";
import { Avatar, Modal, PlanBadge, ago, textareaClass } from "./ui";

type History = Awaited<ReturnType<typeof getPersonHistory>>;

function groupOf(due: string, now: number) {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const t = Date.parse(due);
  if (t < now - 86_400_000) return "overdue";
  if (t <= end.getTime()) return "today";
  return "upcoming";
}

export function Followups({
  people,
  followups,
  templates,
  signature,
  appUrl,
  from,
  newDrops,
  priceDrops = [],
}: {
  people: CrmPerson[];
  followups: CrmFollowup[];
  templates: CrmTemplate[];
  signature: Signature;
  appUrl: string;
  from: string;
  newDrops: { id: string; name: string }[];
  /** Models whose price dropped lately, with how many people who viewed her can be emailed. */
  priceDrops?: { id: string; name: string; wasCents: number; priceCents: number; viewers: number }[];
}) {
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const rows = followups.filter((f) => byId.has(f.user_id));
  const [selected, setSelected] = useState<string | null>(rows[0]?.id ?? null);
  const [compose, setCompose] = useState<{ person: CrmPerson | null; followupId: string | null; templateId: string | null } | null>(null);
  const [phonePanel, setPhonePanel] = useState(false);
  // eslint-disable-next-line react-hooks/purity
  const now = useMemo(() => Date.now(), []);
  const groups = { overdue: [] as CrmFollowup[], today: [] as CrmFollowup[], upcoming: [] as CrmFollowup[] };
  for (const f of rows) groups[groupOf(f.due_at, now)].push(f);
  const current = rows.find((f) => f.id === selected) ?? null;

  const panel = current ? (
    <PersonPanel
      key={current.id}
      followup={current}
      person={byId.get(current.user_id)!}
      templates={templates}
      onEmail={() => setCompose({ person: byId.get(current.user_id)!, followupId: current.id, templateId: current.template_id })}
    />
  ) : (
    <div className="flex h-full min-h-60 items-center justify-center p-8 text-center text-sm text-neutral-500">Pick someone on the left.</div>
  );

  return (
    <div className="flex flex-col gap-4">
      {newDrops.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-500/40 bg-brand-500/5 px-4 py-3 text-sm">
          <p className="text-neutral-200">
            <b className="text-neutral-50">{newDrops[0].name}</b> {newDrops.length > 1 ? `and ${newDrops.length - 1} more were` : "was"} listed and hasn&apos;t been blasted yet.
          </p>
          <Button asChild size="sm">
            <Link href={`/admin?tab=crm&view=blasts&listing=${newDrops[0].id}`}>Blast it</Link>
          </Button>
        </div>
      )}
      {priceDrops.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-500/40 bg-brand-500/5 px-4 py-3 text-sm">
          <p className="text-neutral-200">
            <b className="text-neutral-50">{priceDrops[0].name}</b> dropped from <s className="text-neutral-500">{priceLabel(priceDrops[0].wasCents)}</s> to{" "}
            <b className="text-neutral-50">{priceLabel(priceDrops[0].priceCents)}</b>. {priceDrops[0].viewers} {priceDrops[0].viewers === 1 ? "person who viewed her hasn't" : "people who viewed her haven't"} been emailed.
            {priceDrops.length > 1 ? ` ${priceDrops.length - 1} more ${priceDrops.length === 2 ? "model" : "models"} dropped too.` : ""}
          </p>
          <Button asChild size="sm">
            <Link href={`/admin?tab=crm&view=prices&listing=${priceDrops[0].id}`}>Email them</Link>
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-neutral-400">
          {rows.length ? `${rows.length} to follow up.` : "Nobody to follow up right now."} Alert rules add people here; nothing is emailed until you press Send.
        </p>
        <Button size="sm" variant="secondary" onClick={() => setCompose({ person: null, followupId: null, templateId: null })}>
          New email
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {(["overdue", "today", "upcoming"] as const).map((g) =>
            groups[g].length ? (
              <section key={g}>
                <h3 className={cn("mb-2 text-xs font-bold uppercase tracking-wider", g === "overdue" ? "text-brand-300" : "text-neutral-500")}>
                  {g === "overdue" ? "Overdue" : g === "today" ? "Today" : "Upcoming"} · {groups[g].length}
                </h3>
                <ul className="flex flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
                  {groups[g].map((f) => {
                    const p = byId.get(f.user_id)!;
                    return (
                      <li key={f.id} className="border-b border-neutral-800 last:border-b-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(f.id);
                            if (matchMedia("(max-width: 1023px)").matches) setPhonePanel(true);
                          }}
                          className={cn("flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-neutral-800/60", f.id === selected && "bg-neutral-800/70")}
                        >
                          <Avatar email={p.email} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-semibold text-neutral-100">{p.email}</span>
                              <PlanBadge plan={p.plan} />
                            </div>
                            <div className="truncate text-[13px] text-neutral-400">{f.reason}</div>
                          </div>
                          <span className={cn("shrink-0 text-xs", g === "overdue" ? "text-brand-300" : "text-neutral-500")}>{ago(f.due_at, now)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null,
          )}
        </div>
        <div className="hidden rounded-xl border border-neutral-800 bg-neutral-900/60 lg:block">{panel}</div>
      </div>
      <Modal open={phonePanel && !!current && !compose} onClose={() => setPhonePanel(false)} title={current ? (byId.get(current.user_id)?.email ?? "Person") : "Person"}>
        {panel}
      </Modal>
      {compose && (
        <Compose
          open
          onClose={() => setCompose(null)}
          people={people}
          templates={templates}
          signature={signature}
          appUrl={appUrl}
          from={from}
          person={compose.person}
          followupId={compose.followupId}
          templateId={compose.templateId}
        />
      )}
    </div>
  );
}

function PersonPanel({ followup, person, templates, onEmail }: { followup: CrmFollowup; person: CrmPerson; templates: CrmTemplate[]; onEmail: () => void }) {
  const router = useRouter();
  const [history, setHistory] = useState<History>(null);
  const [note, setNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const template = templates.find((t) => t.id === followup.template_id);

  useEffect(() => {
    let live = true;
    getPersonHistory(person.id).then((h) => {
      if (!live) return;
      setHistory(h);
      setNote(h?.note ?? "");
    });
    return () => {
      live = false;
    };
  }, [person.id]);

  async function act(kind: string, fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(kind);
    setError("");
    const r = await fn();
    setBusy("");
    if (!r.ok) return setError(r.error ?? "Something went wrong.");
    router.refresh();
  }

  const facts = [
    ["Plan", person.plan === "pro" ? "Pro" : person.plan === "beta" ? "Beta Tester" : "Free"],
    ["Tokens", String(person.tokens)],
    ["Characters", String(person.characters)],
    ["Joined", ago(person.createdAt)],
    ["Last sign-in", ago(person.lastSignIn)],
    ["Bought before", person.bought ? "Yes" : "No"],
  ];

  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex items-start gap-3">
        <Avatar email={person.email} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-neutral-50">{person.email}</div>
          <div className="text-sm text-neutral-400">{followup.reason}</div>
        </div>
        <Link href={`/admin/people/${person.id}`} className="shrink-0 text-xs font-semibold text-neutral-400 hover:text-neutral-100">
          Profile →
        </Link>
      </div>
      {person.unsubscribed && <p className="rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-300">Unsubscribed: they can&apos;t be emailed. Mark this done.</p>}
      <dl className="grid grid-cols-3 gap-2">
        {facts.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-neutral-950/50 px-3 py-2">
            <dt className="text-[11px] text-neutral-500">{k}</dt>
            <dd className="text-sm font-semibold text-neutral-100">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={onEmail} disabled={person.unsubscribed || person.tipsOff}>
          {template ? `Email: ${template.name}` : "Email"}
        </Button>
        {[1, 3, 7].map((d) => (
          <Button key={d} size="sm" variant="secondary" disabled={!!busy} onClick={() => act(`s${d}`, () => snoozeFollowup({ id: followup.id, days: d }))}>
            Snooze {d}d
          </Button>
        ))}
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => act("done", () => finishFollowup(followup.id))}>
          {busy === "done" ? "…" : "Done"}
        </Button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-neutral-300">Note</span>
          {!noteSaved && (
            <button
              type="button"
              className="text-xs font-semibold text-brand-300 hover:text-brand-200"
              onClick={async () => {
                const r = await saveNote({ userId: person.id, note });
                if (r.ok) setNoteSaved(true);
                else setError(r.error);
              }}
            >
              Save note
            </button>
          )}
        </div>
        <textarea className={`${textareaClass} min-h-20`} value={note} placeholder="Only you see this." onChange={(e) => { setNote(e.target.value); setNoteSaved(false); }} />
      </div>
      <div>
        <div className="mb-2 text-[13px] font-semibold text-neutral-300">Activity</div>
        {!history ? (
          <p className="text-sm text-neutral-500">Loading…</p>
        ) : history.emails.length + history.followups.length === 0 ? (
          <p className="text-sm text-neutral-500">No emails yet.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {[
              ...history.emails.map((e) => ({ at: e.created_at as string, text: `${e.kind === "blast" ? "New Drop" : "Emailed"}: ${e.subject}`, tag: e.status === "failed" ? "Failed" : e.opened_at ? "Opened" : e.status === "sent" ? "Sent" : String(e.status) })),
              ...history.followups.map((f) => ({ at: f.created_at as string, text: `Follow-up: ${f.reason}`, tag: f.status === "done" ? "Done" : "Open" })),
            ]
              .sort((a, b) => (a.at < b.at ? 1 : -1))
              .slice(0, 12)
              .map((a, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="size-1.5 shrink-0 rounded-full bg-neutral-600" />
                  <span className="min-w-0 flex-1 truncate text-neutral-300">{a.text}</span>
                  <span className="shrink-0 text-xs text-neutral-500">{a.tag} · {ago(a.at)}</span>
                </li>
              ))}
          </ul>
        )}
      </div>
      <AddFollowup userId={person.id} />
    </div>
  );
}

function AddFollowup({ userId }: { userId: string }) {
  const router = useRouter();
  const [days, setDays] = useState("3");
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-neutral-800 pt-4 text-sm text-neutral-400">
      Remind me again in
      <select className="h-8 rounded-lg border border-neutral-700 bg-neutral-950/60 px-2 text-sm text-neutral-100" value={days} onChange={(e) => setDays(e.target.value)}>
        {[1, 3, 7, 14, 30].map((d) => (
          <option key={d} value={d}>
            {d} {d === 1 ? "day" : "days"}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await addFollowup({ userId, days: Number(days), reason: "Check in" });
          setBusy(false);
          router.refresh();
        }}
      >
        Add reminder
      </Button>
    </div>
  );
}
