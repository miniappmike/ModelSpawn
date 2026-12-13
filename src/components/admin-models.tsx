"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfoTip } from "@/components/info-tip";
import { saveSettings } from "@/app/(app)/admin/actions";
import { settingsInput, type Config } from "@/components/admin-console";
import { cn } from "@/lib/utils";

function Field({ id, label, tip, hint, children }: { id: string; label: string; tip: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="flex items-center gap-1.5 text-neutral-200">
        <label htmlFor={id}>{label}</label>
        <InfoTip label={`About the ${label.toLowerCase()}`}>{tip}</InfoTip>
      </span>
      {children}
      {hint && <span className="text-xs text-neutral-500">{hint}</span>}
    </div>
  );
}

/**
 * Admin → AI models: every model your SpicyAPI key runs for people without a key of their own, on one page. The main
 * text model does all the writing and reading; the failsafe takes over when it declines; the image model makes images
 * paid with tokens.
 */
export function ModelsForm({ config }: { config: Config }) {
  const router = useRouter();
  const [c, setC] = useState(config);
  const [msg, setMsg] = useState<{ text: string; ok: boolean }>();
  const [pending, start] = useTransition();
  const failsafe = c.serverFailsafeModel ?? "";
  const same = !!failsafe.trim() && failsafe.trim() === c.serverModel.trim();
  const inputCls = "h-11 font-mono text-base sm:h-10 sm:text-sm";

  return (
    <section className="panel flex flex-col gap-5 p-5" aria-labelledby="models-title">
      <div>
        <h2 id="models-title" className="font-display text-lg font-bold text-neutral-50">AI models on your key</h2>
        <p className="text-sm text-neutral-400">
          The SpicyAPI models your key runs for everyone without their own key. Pro accounts on their own key use the models in their own Settings → API keys.
          Changes apply within about 15 seconds.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Text</h3>
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Field
            id="model-main"
            label="Main text model"
            tip="Does every text job: writing prompts (Inject, Director, Variants, Carousel, UGC), the profile builder, reading sheets, likeness checks, overlay cleanup and shortening prompts. It is sent photos, so it must read images."
          >
            <Input id="model-main" value={c.serverModel} onChange={(e) => setC((x) => ({ ...x, serverModel: e.target.value }))} className={inputCls} autoComplete="off" spellCheck={false} />
          </Field>
          <Field
            id="model-failsafe"
            label="Failsafe text model"
            tip="Used only when the main model declines a job, and a second try declines too. It gets the same photos and instructions, so pick one that reads images. Leave empty for no failsafe."
            hint={same ? <span className="text-amber-300">Same as the main model, so it would never help. Pick a different one.</span> : failsafe.trim() ? "Takes over when the main model declines twice." : "Off. Leave empty for no failsafe."}
          >
            <div className="flex gap-2">
              <Input
                id="model-failsafe"
                value={failsafe}
                placeholder="e.g. a model that reads images"
                onChange={(e) => setC((x) => ({ ...x, serverFailsafeModel: e.target.value }))}
                className={cn(inputCls, same && "border-amber-400/70")}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={same || undefined}
              />
              {failsafe && (
                <Button type="button" variant="ghost" className="h-11 shrink-0 sm:h-10" onClick={() => setC((x) => ({ ...x, serverFailsafeModel: null }))}>
                  Clear
                </Button>
              )}
            </div>
          </Field>
        </div>
        <p className="text-xs text-neutral-500">
          When the main model declines: it gets one more try, then the failsafe does the job. If the failsafe declines too, the person sees the usual
          &ldquo;the text model declined&rdquo; message and isn&apos;t charged. Each extra try is one more AI call on your key.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Images</h3>
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Field id="model-image" label="Image model" tip="The SpicyAPI image model used for images paid with tokens.">
            <Input id="model-image" value={c.serverImageModel} onChange={(e) => setC((x) => ({ ...x, serverImageModel: e.target.value }))} className={inputCls} autoComplete="off" spellCheck={false} />
          </Field>
        </div>
      </div>

      <p className="text-xs text-neutral-500">No prices to enter: every call on SpicyAPI is costed at what SpicyAPI actually charged (see Costs).</p>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          disabled={pending || same}
          onClick={() =>
            start(async () => {
              const r = await saveSettings(settingsInput(c));
              setMsg(r.ok ? { text: "Saved.", ok: true } : { text: r.error, ok: false });
              if (r.ok) router.refresh();
            })
          }
        >
          {pending ? "Saving..." : "Save changes"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => { setC(config); setMsg(undefined); }}>Undo</Button>
        {msg && <span role="status" className={cn("text-sm", msg.ok ? "text-emerald-300" : "text-red-400")}>{msg.text}</span>}
      </div>
    </section>
  );
}
