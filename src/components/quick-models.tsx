"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/email-prefs";
import { addQuickModel, makeQuickDefault, saveQuickModels, type QuickResult } from "@/app/(app)/settings/api-keys/actions";
import { modelLabel, type QuickKind, type QuickModels } from "@/lib/quick-models";
import { cn } from "@/lib/utils";

/**
 * Settings → "Models you can switch between": the models a page's Image model and Text model buttons offer on their own
 * key. The Settings model for the job is the default; others are added (checked on their key first), switched on or off,
 * made the default or removed. Every change saves at once.
 */
export function QuickModelsCard({ value, defaults }: { value: QuickModels; defaults: { image: string | null; text: string | null } }) {
  const router = useRouter();
  const [models, setModels] = useState(value);
  const [msg, setMsg] = useState<{ kind: QuickKind; text: string; ok: boolean }>();
  const [busy, start] = useTransition();

  const run = (kind: QuickKind, p: () => Promise<QuickResult>, done?: string) =>
    start(async () => {
      const r = await p();
      if (!r.ok) return setMsg({ kind, text: r.error, ok: false });
      setModels(r.models);
      setMsg(r.note || done ? { kind, text: r.note ?? done!, ok: true } : undefined);
      router.refresh();
    });
  const save = (kind: QuickKind, next: QuickModels) => {
    setModels(next);
    run(kind, () => saveQuickModels(next));
  };

  return (
    <section id="models" className="panel scroll-mt-24 p-5 max-sm:p-4" aria-labelledby="quick-models-title">
      <h2 id="quick-models-title" className="font-display text-lg font-bold text-neutral-50">Models you can switch between</h2>
      <p className="mt-1 text-sm leading-relaxed text-neutral-400">
        Turn on the models you want on the Image model and Text model buttons at the top of every tool page, so you can change model for a page without
        coming back here. The default is the model in your key&apos;s settings above, used unless you switch.
      </p>
      {(["image", "text"] as const).map((kind) =>
        defaults[kind] ? (
          <Section
            key={kind}
            kind={kind}
            def={defaults[kind]!}
            entries={models[kind]}
            busy={busy}
            msg={msg?.kind === kind ? msg : undefined}
            onToggle={(id, on) => save(kind, { ...models, [kind]: models[kind].map((e) => (e.id === id ? { ...e, on } : e)) })}
            onRemove={(id) => save(kind, { ...models, [kind]: models[kind].filter((e) => e.id !== id) })}
            onDefault={(id) => run(kind, () => makeQuickDefault(kind, id), `${modelLabel(id)} is your default now.`)}
            onAdd={(id, done) =>
              start(async () => {
                const r = await addQuickModel(kind, id);
                if (!r.ok) return setMsg({ kind, text: r.error, ok: false });
                setModels(r.models);
                setMsg({ kind, text: r.note ?? `Added ${modelLabel(id)}. It works on your key.`, ok: true });
                done();
                router.refresh();
              })
            }
          />
        ) : null,
      )}
    </section>
  );
}

function Section(p: {
  kind: QuickKind;
  def: string;
  entries: { id: string; on: boolean }[];
  busy: boolean;
  msg?: { text: string; ok: boolean };
  onToggle: (id: string, on: boolean) => void;
  onRemove: (id: string) => void;
  onDefault: (id: string) => void;
  onAdd: (id: string, done: () => void) => void;
}) {
  const [draft, setDraft] = useState("");
  const rows = p.entries.filter((e) => e.id !== p.def);
  const title = p.kind === "image" ? "Image models" : "Text models";
  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-neutral-400">
        <span>
          {title}
          {p.kind === "text" && <span className="ml-1 font-normal normal-case tracking-normal text-neutral-500 max-sm:hidden">· write the prompts and read photos</span>}
        </span>
        <span className="font-normal normal-case tracking-normal text-neutral-500">{1 + rows.filter((e) => e.on).length} on</span>
      </div>
      <ul className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950/40">
        <Row kind={p.kind} id={p.def} isDefault />
        {rows.map((e) => (
          <Row key={e.id} kind={p.kind} id={e.id} on={e.on} busy={p.busy} onToggle={(on) => p.onToggle(e.id, on)} onRemove={() => p.onRemove(e.id)} onDefault={() => p.onDefault(e.id)} />
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) p.onAdd(draft.trim(), () => setDraft(""));
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={p.kind === "image" ? "Add a model ID, e.g. bytedance/seedream-5.5/edit" : "Add a model ID, e.g. zai/glm-5.3-vision/chat"}
          aria-label={`${p.kind === "image" ? "Image" : "Text"} model ID to add`}
          className="h-11 font-mono text-base sm:h-10 sm:text-sm"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <Button type="submit" variant="secondary" className="h-11 shrink-0 sm:h-10" disabled={p.busy || !draft.trim()}>
          {p.busy ? "Checking..." : <><span className="max-sm:hidden">Add &amp; check</span><span className="sm:hidden">Add</span></>}
        </Button>
      </form>
      {p.msg && <p role="status" className={cn("mt-2 text-xs", p.msg.ok ? "text-emerald-300" : "text-red-400")}>{p.msg.text}</p>}
      {p.kind === "text" && !p.msg && <p className="mt-2 text-xs text-neutral-500">Pick models that read photos: the prompt writers are sent her sheets and your target photos.</p>}
    </div>
  );
}

function Row(p: { kind: QuickKind; id: string; isDefault?: boolean; on?: boolean; busy?: boolean; onToggle?: (on: boolean) => void; onRemove?: () => void; onDefault?: () => void }) {
  return (
    <li className={cn("flex min-h-[3.75rem] items-center gap-3 border-t border-neutral-800 px-3.5 py-2.5 first:border-t-0 max-sm:gap-2 max-sm:px-3", !p.isDefault && !p.on && "opacity-70")}>
      <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg max-sm:hidden", p.kind === "image" ? "bg-brand-500/15 text-brand-300" : "bg-iris-500/15 text-iris-300")} aria-hidden="true">
        {p.kind === "image" ? (
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-5 4 4 3-3 4 4" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19h4L19 9l-4-4L5 15z" /><path d="m13 7 4 4" /></svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-neutral-100">
          {modelLabel(p.id)}
          {p.isDefault && <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-brand-300 ring-1 ring-brand-500/40">★ Default</span>}
        </p>
        <p className="truncate font-mono text-xs text-neutral-500">{p.id}</p>
      </div>
      {!p.isDefault && (
        <>
          <button type="button" disabled={p.busy} onClick={p.onDefault} title="Make default" aria-label={`Make ${p.id} the default`} className="flex h-9 shrink-0 items-center justify-center rounded-lg border border-neutral-700 px-2.5 text-xs text-neutral-300 transition-colors hover:border-neutral-500 hover:text-white disabled:opacity-50 max-sm:w-9 max-sm:px-0">
            <span className="max-sm:hidden">Make default</span>
            <span className="text-base sm:hidden" aria-hidden="true">☆</span>
          </button>
          <Switch on={!!p.on} onChange={(v) => p.onToggle?.(v)} disabled={p.busy} label={`Show ${p.id} on the model button`} />
          <button type="button" disabled={p.busy} onClick={p.onRemove} aria-label={`Remove ${p.id}`} className="flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-red-300 disabled:opacity-50">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
          </button>
        </>
      )}
    </li>
  );
}
