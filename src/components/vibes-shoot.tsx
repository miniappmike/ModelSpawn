"use client";

import Link from "next/link";
import { ViewPhoto } from "@/components/view-photo";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import { Modal } from "@/components/crm/ui";
import { ImageDrop } from "@/components/image-drop";
import { uploadImage } from "@/components/image-slot";
import { SpiceSlider } from "@/components/spice-slider";
import { TokenCost } from "@/components/token-icon";
import { PinToReferences } from "@/components/pin-to-references";
import { useApp } from "@/components/app-context";
import { ModelSwitch } from "@/components/page-model";
import { tokenGate } from "@/components/out-of-tokens";
import { writeVibeShoot } from "@/app/(app)/characters/vibes-actions";
import { startImageGeneration } from "@/app/(app)/generate/actions";
import { checkGeneration, POLL_MS } from "@/lib/generation-check";
import { reportModelRefused, usePageModelForRequest } from "@/lib/page-model";
import { reportGeneration, usageChanged, viewImage } from "@/lib/panel-events";
import { GENERATE_STAGGER_MS } from "@/lib/stagger";
import { IMAGE_CREDITS, VIBES_CREDITS } from "@/lib/plans";
import { DEFAULT_SPICE, type SpiceLevel } from "@/lib/variants-meta";
import { MAX_VIBE_NOTE, OPEN_VIBES_EVENT, openVibes, VIBE_ASPECT_RATIO, VIBE_SHOTS } from "@/lib/vibes-meta";
import type { ImageResolution } from "@/lib/ai/providers/types";
import { cn } from "@/lib/utils";

const SIZES: { id: ImageResolution; label: string }[] = [
  { id: "1k", label: "1K" },
  { id: "1.5k", label: "1.5K" },
  { id: "2k", label: "2K" },
];
const DEFAULT_SIZE: ImageResolution = "2k";
const MAX_CHECKS = 90; // about 7 minutes at POLL_MS

interface Shot {
  title: string;
  camera: string;
  summary: string;
  brief: string;
}
type Phase = "idle" | "starting" | "running" | "done" | "failed";
interface ShotState {
  on: boolean;
  size: ImageResolution;
  phase: Phase;
  generationId?: string;
  url?: string;
  downloadUrl?: string;
  error?: string;
}
interface Plan {
  vibe: { title: string; summary: string; tags: string[] };
  shots: Shot[];
}

function Sparkle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("h-4 w-4 fill-current", className)}>
      <path d="M12 2l1.8 5.6L19.5 9.5l-5.7 1.9L12 17l-1.8-5.6L4.5 9.5l5.7-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" opacity=".7" />
    </svg>
  );
}

const newTag = "pointer-events-none absolute -right-1.5 -top-2.5 z-10 rounded-full bg-gradient-to-b from-brand-400 to-brand-600 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-[0_4px_14px_-4px_rgb(232_38_94/0.8)]";

/** The tile at the end of her reference photos row (H): opens the Vibes shoot pop-up. */
export function VibesShootTile({ empty }: { empty: number }) {
  return (
    <button
      type="button"
      onClick={openVibes}
      className="relative flex h-24 w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-brand-500/65 bg-gradient-to-br from-brand-500/30 to-iris-500/25 p-1 text-center text-white shadow-[0_6px_20px_-8px_rgb(232_38_94/0.7)] transition-transform active:scale-95 max-sm:h-[4.5rem] max-sm:w-[4.5rem] 2xl:h-28 2xl:w-28"
    >
      <span className={newTag}>NEW</span>
      <Sparkle />
      <span className="text-xs font-bold leading-tight max-sm:text-[11px]">Vibes shoot</span>
      <span className="text-[10px] leading-tight text-neutral-300">fill {empty} spot{empty === 1 ? "" : "s"}</span>
    </button>
  );
}

/**
 * Her header strip (I): after her photos, a "Fill N more" tile and the empty reference spots. Phones show them in a
 * three-across grid (with at most three empty spots), so nothing is cut off at the edge.
 */
export function VibesShootStrip({ empty, filled }: { empty: number; filled: number }) {
  return (
    <>
      {/* Hover (mouse only): the tile lifts and glows, and the empty spots after it light up pink to show what it fills. */}
      <li className="peer/vibes relative shrink-0 snap-start max-sm:w-auto w-36 sm:w-44">
        <button
          type="button"
          onClick={openVibes}
          className="group/vibes flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-brand-500/70 bg-gradient-to-br from-brand-500/45 to-iris-500/35 p-3 text-center text-white shadow-[0_10px_30px_-10px_rgb(232_38_94/0.8)] transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-brand-300 hover:shadow-[0_18px_40px_-14px_rgb(232_38_94/0.9)] motion-safe:hover:-translate-y-1 active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:group-hover/vibes:rotate-12 motion-safe:group-hover/vibes:scale-110 max-sm:h-8 max-sm:w-8">
            <Sparkle />
          </span>
          <span className="font-display text-sm font-bold leading-tight max-sm:text-xs">
            Fill {empty} more with a Vibes shoot
          </span>
          <span className="text-[11px] text-white/75 max-sm:hidden">One photo in, {VIBE_SHOTS} shots out</span>
        </button>
        <span className={newTag}>NEW</span>
      </li>
      {Array.from({ length: empty }, (_, i) => (
        <li
          key={i}
          aria-hidden="true"
          className={cn(
            "flex aspect-[3/4] w-36 shrink-0 snap-start items-end rounded-2xl border-[1.5px] border-dashed border-white/25 bg-black/25 p-2.5 text-[11px] font-semibold text-white/55 transition-colors duration-200 peer-hover/vibes:border-brand-400/75 peer-hover/vibes:bg-gradient-to-b peer-hover/vibes:from-brand-500/15 peer-hover/vibes:to-iris-500/10 peer-hover/vibes:text-white/85 max-sm:w-auto sm:w-44",
            i >= 3 && "max-sm:hidden",
          )}
        >
          Reference {filled + i + 1}
        </li>
      ))}
    </>
  );
}

/** The Vibes shoot pop-up, mounted once on her character page and opened by the tile or the strip. */
export function VibesShootDialog({ characterId, name, hasSheets, refCount }: { characterId: string; name: string; hasSheets: boolean; refCount: number }) {
  const router = useRouter();
  const { billing = "credits" } = useApp();
  const tokens = billing === "credits";
  // The Image model / Text model picks for her page (the buttons at the top of this pop-up), as on the tool pages.
  const pageModel = usePageModelForRequest();
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<{ file?: File; preview: string; path?: string } | null>(null);
  const [spice, setSpice] = useState<SpiceLevel>(DEFAULT_SPICE);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [states, setStates] = useState<ShotState[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const show = () => setOpen(true);
    window.addEventListener(OPEN_VIBES_EVENT, show);
    return () => {
      alive.current = false;
      window.removeEventListener(OPEN_VIBES_EVENT, show);
    };
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const patch = (i: number, p: Partial<ShotState>) => setStates((l) => l.map((s, j) => (j === i ? { ...s, ...p } : s)));

  async function write() {
    if (!photo || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const path = photo.path ?? (await uploadImage(photo.file as File, "target"));
      setPhoto({ ...photo, path });
      const res = await writeVibeShoot({ imagePath: path, characterId, note, spice });
      usageChanged();
      if (!res.ok) {
        if (res.redirectTo) return router.push(res.redirectTo);
        return setError(tokenGate(res.error));
      }
      setPlan({ vibe: res.vibe, shots: res.shots });
      setStates(res.shots.map(() => ({ on: true, size: DEFAULT_SIZE, phase: "idle" })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't plan the shoot. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // One shot: start it (Director writes the final prompt from the brief, with her sheets), then check until it's ready.
  async function run(i: number, shot: Shot, size: ImageResolution) {
    patch(i, { phase: "starting", error: undefined });
    const tray = { key: crypto.randomUUID(), label: `Vibes: ${shot.title}`, prompt: shot.brief };
    reportGeneration({ ...tray, state: "generating" });
    const started = await startImageGeneration({
      kind: "inject",
      characterId,
      extraPaths: [],
      prompt: shot.brief,
      resolution: size,
      aspectRatio: VIBE_ASPECT_RATIO,
      outputFormat: "jpeg",
      meta: { direct: true, real: true },
      ...(pageModel ? { model: pageModel } : {}),
      clientRef: crypto.randomUUID(),
    }).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Couldn't start the image. Try again.", redirectTo: undefined }));
    if (!started.ok) {
      reportGeneration({ ...tray, state: "failed", error: tokenGate(started.error) });
      if ("reason" in started && started.reason) reportModelRefused({ reason: started.reason, model: pageModel ?? null });
      if (started.redirectTo && alive.current) return router.push(started.redirectTo);
      return patch(i, { phase: "failed", error: started.error });
    }
    usageChanged();
    patch(i, { phase: "running", generationId: started.generationId });
    reportGeneration({ ...tray, state: "generating", generationId: started.generationId });
    for (let n = 0; n < MAX_CHECKS; n++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (!alive.current) return reportGeneration({ ...tray, state: "generating", generationId: started.generationId, detached: true });
      const s = await checkGeneration(started.generationId).catch(() => null);
      if (!s) continue;
      if (!s.ok) return patch(i, { phase: "failed", error: s.error });
      if (s.state === "complete") {
        reportGeneration({ ...tray, state: "ready", url: s.url, downloadUrl: s.downloadUrl });
        return patch(i, { phase: "done", url: s.url, downloadUrl: s.downloadUrl });
      }
      if (s.state === "failed") {
        reportGeneration({ ...tray, state: "failed", error: s.error });
        return patch(i, { phase: "failed", error: s.error });
      }
    }
    patch(i, { phase: "failed", error: "Still working on it. It will show up in the tray and the Library when it's ready." });
  }

  function generateAll() {
    if (!plan) return;
    const todo = states.map((s, i) => ({ s, i })).filter(({ s }) => s.on && (s.phase === "idle" || s.phase === "failed"));
    todo.forEach(({ s, i }, k) => setTimeout(() => void run(i, plan.shots[i], s.size), k * GENERATE_STAGGER_MS));
  }

  const pending = states.filter((s) => s.on && (s.phase === "idle" || s.phase === "failed"));
  const total = pending.reduce((n, s) => n + IMAGE_CREDITS[s.size], 0);
  const working = states.some((s) => s.phase === "starting" || s.phase === "running");
  const allSize = states.length && states.every((s) => s.size === states[0].size) ? states[0].size : null;
  const empty = Math.max(0, 10 - refCount);

  const sizePicker = (value: ImageResolution | null, onPick: (r: ImageResolution) => void, label: string, disabled = false) => (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex shrink-0 gap-0.5 rounded-full border border-neutral-800 bg-neutral-950/60 p-0.5", disabled && "opacity-40")}>
      {SIZES.map((x) => (
        <button
          key={x.id}
          type="button"
          role="radio"
          aria-checked={value === x.id}
          disabled={disabled}
          onClick={() => onPick(x.id)}
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors max-sm:px-2.5 max-sm:py-1",
            value === x.id ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white" : "text-neutral-400 hover:text-neutral-100",
          )}
        >
          {x.label}
        </button>
      ))}
    </div>
  );

  const footer = !hasSheets ? null : plan ? (
    <>
      <p className="mr-auto text-xs text-neutral-500 max-sm:w-full">Untick any you don&apos;t want. Tap a size to change it: the total updates as you go. Pin It the ones that look most like her.</p>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => void write()} className="max-sm:h-12 max-sm:w-full">
        {busy ? "Rewriting…" : "Rewrite"}
        {tokens && !busy && <TokenCost n={VIBES_CREDITS} />}
      </Button>
      <Button type="button" disabled={!pending.length || busy} onClick={generateAll} className="max-sm:h-12 max-sm:w-full">
        Generate {pending.length}
        {tokens && pending.length > 0 && <TokenCost n={total} onPink />}
      </Button>
    </>
  ) : (
    <Button type="button" disabled={!photo || busy} onClick={() => void write()} className="max-sm:h-12 max-sm:w-full">
      {busy ? <Spinner className="h-4 w-4" /> : <Sparkle />}
      {busy ? "Reading her vibe…" : `Read the vibe and write ${VIBE_SHOTS} shots`}
      {tokens && !busy && <TokenCost n={VIBES_CREDITS} onPink />}
    </Button>
  );

  return (
    <Modal open={open} onClose={close} title={`Vibes shoot for ${name}`} wide={!!plan} footer={footer}>
      {!hasSheets ? (
        <div className="flex flex-col gap-3 text-sm text-neutral-300">
          <p>A Vibes shoot needs {name}&apos;s face sheet and body sheet, so every shot keeps her face and body.</p>
          <Button asChild className="w-fit">
            <Link href={`/reference-sheet?character=${characterId}`}>Make her sheets</Link>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ModelSwitch kinds={["image", "text"]} layer="max-sm:z-[65]" />
          <p className="text-sm text-neutral-400">
            {refCount}/10 reference photos.{empty ? ` Pin up to ${empty} more.` : " Pinning another replaces one in turn."}
          </p>

          {!plan && (
            <>
              <ImageDrop
                title="Vibe photo"
                hint="Doesn't have to be her."
                preview={photo?.preview}
                disabled={busy}
                onPick={(file) => setPhoto({ file, preview: URL.createObjectURL(file) })}
                onClear={() => setPhoto(null)}
              />
              <p className="-mt-2 text-xs text-neutral-500">
                Any photo with the vibe you want. The AI reads only the vibe: the places, style, colours and mood. Her face, hair and body always come from her sheets, so every shot is her.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="vibes-spice">Spice</Label>
                  <SpiceSlider id="vibes-spice" value={spice} onChange={setSpice} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="vibes-note">
                    Creative direction <span className="font-normal text-neutral-500">(optional)</span>
                  </Label>
                  <Textarea id="vibes-note" rows={2} maxLength={MAX_VIBE_NOTE} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. keep it summery, include one beach shot" />
                </div>
              </div>
            </>
          )}

          {plan && (
            <>
              <div className="flex gap-3.5 rounded-2xl border border-brand-500/40 bg-gradient-to-br from-brand-500/12 to-iris-500/10 p-3.5 max-sm:flex-col">
                {photo && (
                  <ViewPhoto url={photo.preview} title="Your vibe photo" className="shrink-0 self-start rounded-xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.preview} alt="Your vibe photo" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  </ViewPhoto>
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-display text-[15px] font-bold text-neutral-50">
                    <Sparkle className="text-brand-300" />
                    Her vibe: {plan.vibe.title}
                  </p>
                  {plan.vibe.summary && <p className="mt-1 text-sm text-neutral-400">{plan.vibe.summary}</p>}
                  {plan.vibe.tags.length > 0 && (
                    <ul className="mt-2.5 flex flex-wrap gap-1.5">
                      {plan.vibe.tags.map((t) => (
                        <li key={t} className="rounded-full border border-brand-500/70 bg-brand-500/15 px-3 py-1 text-[13px] text-neutral-50">{t}</li>
                      ))}
                    </ul>
                  )}
                  <button type="button" onClick={() => setPlan(null)} disabled={working} className="mt-2.5 text-xs font-semibold text-brand-300 underline-offset-2 hover:underline disabled:opacity-40">
                    Change photo
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-neutral-100">{plan.shots.length} shots</span>
                <span className="flex items-center gap-2 text-xs text-neutral-500">
                  <span className="max-sm:hidden">Size for all</span>
                  {sizePicker(allSize, (r) => setStates((l) => l.map((s) => (s.phase === "idle" || s.phase === "failed" ? { ...s, size: r } : s))), "Size for all shots")}
                </span>
              </div>

              <ul className="flex flex-col">
                {plan.shots.map((shot, i) => {
                  const s = states[i];
                  if (!s) return null;
                  const locked = s.phase !== "idle" && s.phase !== "failed";
                  return (
                    <li key={i} className="flex items-start gap-3 border-t border-neutral-800 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Include ${shot.title}`}
                        checked={s.on}
                        disabled={locked}
                        onChange={(e) => patch(i, { on: e.target.checked })}
                        className="mt-1 h-[18px] w-[18px] shrink-0 accent-brand-500"
                      />
                      {(s.phase === "running" || s.phase === "starting" || s.phase === "done") && (
                        <button
                          type="button"
                          disabled={!s.url}
                          onClick={() => s.url && viewImage({ url: s.url, downloadUrl: s.downloadUrl, title: `${name}: ${shot.title}`, prompt: shot.brief, generated: true, generationId: s.generationId })}
                          className="flex aspect-[3/4] w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-950 ring-1 ring-neutral-800 sm:w-20"
                          aria-label={s.url ? `View ${shot.title}` : "Making this image"}
                        >
                          {s.url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={s.url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Spinner className="h-5 w-5" />
                          )}
                        </button>
                      )}
                      <div className={cn("min-w-0 flex-1", !s.on && "opacity-45")}>
                        <p className="text-sm font-semibold text-neutral-50">{shot.title}</p>
                        <span className="mt-1 inline-block rounded-full bg-iris-500/20 px-2 py-0.5 text-[11px] font-semibold text-iris-200">{shot.camera}</span>
                        {shot.summary && <p className="mt-1 text-xs text-neutral-500 max-sm:line-clamp-2">{shot.summary}</p>}
                        {s.phase === "failed" && s.error && <p role="alert" className="mt-1 text-xs text-red-400">{s.error}</p>}
                        {s.phase === "done" && s.generationId && <PinToReferences generationId={s.generationId} characterId={characterId} className="mt-2" />}
                      </div>
                      {!locked && sizePicker(s.size, (r) => patch(i, { size: r }), `Size for ${shot.title}`, !s.on)}
                      {(s.phase === "starting" || s.phase === "running") && <span className="shrink-0 text-xs text-neutral-500">Making…</span>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        </div>
      )}
    </Modal>
  );
}
