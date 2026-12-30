"use client";

import { AspectPicker } from "@/components/aspect-picker";
import { DownloadLink } from "@/components/download-link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { useApp, useGeneration } from "@/components/app-context";
import { IMAGE_CREDITS, XREF_CREDITS, imageTokens } from "@/lib/plans";
import { getXRefCount } from "@/app/(app)/characters/xref-actions";
import { TokenCost } from "@/components/token-icon";
import { InfoTip } from "@/components/info-tip";
import { Spinner } from "@/components/ui/spinner";
import { checkImageGeneration, findGenerationByRef, quoteImageGeneration, startImageGeneration } from "@/app/(app)/generate/actions";
import { awaitOrRecover } from "@/lib/recoverable";
import type { AiFailure } from "@/lib/ai/failure";
import { openHistory, reportGeneration, viewImage } from "@/lib/panel-events";
import { featureLabel } from "@/lib/ledger-types";
import { GENERATION_RETENTION_HOURS } from "@/lib/retention";
import { IMAGE_ASPECT_RATIOS, IMAGE_RESOLUTIONS, type ImageAspectRatio, type ImageOutputFormat, type ImageResolution } from "@/lib/ai/providers/types";
import type { InjectMeta } from "@/lib/inject-meta";
import { LikenessPanel, type ImageRef } from "@/components/likeness-panel";
import { PinToReferences } from "@/components/pin-to-references";
import { reportModelRefused, usePageModelForRequest } from "@/lib/page-model";
import { checkGeneration, POLL_MS } from "@/lib/generation-check";
import { forgetGeneration, latestForRequest, rememberGeneration, requestHash, waitOrWake } from "@/lib/pending-generations";
import { tokenGate } from "@/components/out-of-tokens";
import { GENERATE_STAGGER_MS } from "@/lib/stagger";

type Phase = "starting" | "running" | "done" | "failed";
type Run = { id: string; phase: Phase; message?: string; result?: Result };
interface Result {
  generationId: string;
  url: string;
  downloadUrl: string;
}

const MAX_POLLS = 53; // about 7 minutes
const select = "h-8 rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-2 text-sm";

/**
 * Turns a prompt into an image. The pictures it uses are the character's references first, then `extraPaths`,
 * which is the order the prompts were written for (@image1, @image2, ...). An Inject prompt passes `meta` instead, and
 * the server picks and frames the images (a photo edit of the target, or her references alone).
 */
/** Generate controls, shown only when image generation is on for the account (own Image key + turned on in Settings). */
// One lookup per character for a minute, however many cards ask (so photos added on her page show up soon after).
const xrefCounts = new Map<string, { at: number; n: Promise<number> }>();
const xrefCountFor = (characterId: string) => {
  const hit = xrefCounts.get(characterId);
  if (hit && Date.now() - hit.at < 60_000) return hit.n;
  const n = getXRefCount(characterId).catch(() => 0);
  xrefCounts.set(characterId, { at: Date.now(), n });
  return n;
};

export function GenerateImage(props: GenerateImageProps) {
  return useGeneration() ? <GenerateImageInner {...props} /> : null;
}

type GenerateImageProps = Parameters<typeof GenerateImageInner>[0];

function GenerateImageInner({
  prompt,
  characterId,
  extraPaths,
  kind,
  freeImagesLeft = null,
  aspectRatio: lockedAspectRatio,
  defaultResolution = "1k",
  actionLabel = "Generate image",
  renderActions,
  runSignal,
  runDelayMs = 0,
  meta,
  autoAspectRatio,
  matchTarget = false,
  autoStart = false,
  compareTo,
  checkLikeness = true,
  historyId,
  xrefs = true,
  compactMobileSettings,
}: {
  prompt: string;
  characterId?: string | null;
  extraPaths: string[];
  kind: "inject" | "direct_swap" | "edit" | "variant" | "carousel" | "face_fix" | "likeness_fix" | "reference_sheet" | "group_photo" | "art_to_real" | "ugc";
  /** Free plan: images left (generated at 1k, no price shown). `null` means a Pro or admin account. */
  freeImagesLeft?: number | null;
  /** Fixes the shape and hides its choice (a sheet has a set layout). */
  aspectRatio?: ImageAspectRatio;
  /** The size to start on; a free account always gets 1k. */
  defaultResolution?: ImageResolution;
  /** What the button says before the price, for example "Make face sheet". */
  actionLabel?: string;
  /** Extra controls shown under the finished image, such as saving it somewhere. */
  renderActions?: (result: Result) => React.ReactNode;
  /** Each time this goes up, the image is generated as if the button were pressed (used by "Generate all"). */
  runSignal?: number;
  /** How long after "Generate all" this one waits before it starts, so a batch is staggered. */
  runDelayMs?: number;
  /** Inject: what the server needs to frame the prompt for the image model. */
  meta?: InjectMeta;
  /** The shape to start on (the ratio closest to the target photo). */
  autoAspectRatio?: ImageAspectRatio;
  /**
   * Always use `autoAspectRatio` (no shape picker). Swap into photo: a shape other than the target's makes the model
   * fill the extra room with copies of her from the reference sheets.
   */
  matchTarget?: boolean;
  /** Start as soon as it appears (a fix the person just asked for). */
  autoStart?: boolean;
  /** For a fix: the image it fixes, so the likeness check says whether the fix got closer to her. */
  compareTo?: ImageRef;
  /** false for images that don't show her fully (a carousel detail or flat lay), so no likeness check runs. */
  checkLikeness?: boolean;
  /** The History prompt this runs, so History can open the image from it. */
  historyId?: string | null;
  /** Show the "X references" checkbox (her X Reference photos are sent last). Off where the page has its own. */
  xrefs?: boolean;
  /** Phone-only disclosure for secondary settings. Desktop controls keep their existing arrangement. */
  compactMobileSettings?: { summary?: string; extra?: React.ReactNode };
}) {
  const router = useRouter();
  const free = freeImagesLeft !== null;
  const { billing = "credits" } = useApp();
  const [resolution, setResolution] = useState<ImageResolution>(defaultResolution);
  const [chosenAspectRatio, setAspectRatio] = useState<ImageAspectRatio>(autoAspectRatio ?? DEFAULT_ASPECT_RATIO);
  const targetShape = matchTarget ? autoAspectRatio : undefined;
  const aspectRatio = lockedAspectRatio ?? targetShape ?? chosenAspectRatio;
  const [outputFormat, setOutputFormat] = useState<ImageOutputFormat>("jpeg");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  // The size, shape and format last chosen anywhere on the site come back on every card, so images are made the same
  // way without choosing again. A sheet (fixed shape) keeps its own. Read after mounting, so the server render matches.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const apply = () => {
      const last = lockedAspectRatio ? null : readLastSettings();
      if (!last) return;
      if (last.resolution && (IMAGE_RESOLUTIONS as readonly string[]).includes(last.resolution)) setResolution(last.resolution);
      if (last.aspectRatio && (IMAGE_ASPECT_RATIOS as readonly string[]).includes(last.aspectRatio)) setAspectRatio(last.aspectRatio);
      if (last.outputFormat === "jpeg" || last.outputFormat === "png") setOutputFormat(last.outputFormat);
    };
    apply();
    setLoaded(true);
    // A choice made on another card (or in another tab) applies to this one too.
    const onStorage = (e: StorageEvent) => e.key === LAST_SETTINGS_KEY && apply();
    window.addEventListener(SETTINGS_EVENT, apply);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(SETTINGS_EVENT, apply);
      window.removeEventListener("storage", onStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [price, setPrice] = useState<string | null>(null);
  // Every press is its own run, so a second image can start while the first is still being made. Newest first.
  const [runs, setRuns] = useState<Run[]>([]);
  const patchRun = (id: string, p: Partial<Run>) => setRuns((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The page's one-off model, when its box has one.
  const pageModel = usePageModelForRequest();
  const [xref, setXref] = useState(false);
  const showXref = xrefs && !!characterId && kind !== "reference_sheet" && kind !== "group_photo";
  const sentMeta: InjectMeta | undefined = showXref && xref ? { ...meta, xref: true } : meta;
  const request = {
    kind,
    characterId: characterId ?? null,
    extraPaths,
    prompt,
    resolution: free ? "1k" : resolution,
    aspectRatio,
    outputFormat,
    ...(sentMeta ? { meta: sentMeta } : {}),
    ...(historyId ? { historyId } : {}),
    ...(pageModel ? { model: pageModel } : {}),
  };
  // Something to send: pictures, or (for a framed Inject prompt) a character whose references the server picks.
  const hasImages = extraPaths.length > 0 || (!!sentMeta && (!!characterId || !!sentMeta.target || (sentMeta.group?.length ?? 0) >= 2));
  const requestKey = JSON.stringify(request);

  // With X references on (this card's box, or the page's own, as Inject sends it), each of her X Reference photos adds
  // XREF_CREDITS, so the button's price counts them. Looked up once per character for the whole page.
  const sendsXrefs = !!sentMeta?.xref && !!characterId && kind !== "reference_sheet" && kind !== "group_photo";
  const [xrefCount, setXrefCount] = useState(0);
  useEffect(() => {
    if (!sendsXrefs || billing !== "credits" || !characterId) return;
    let live = true;
    void xrefCountFor(characterId).then((n) => live && setXrefCount(n));
    return () => {
      live = false;
    };
  }, [sendsXrefs, billing, characterId]);
  // Cards started by a "Generate all" button (they take runSignal) tell it their X reference tokens, for its total.
  const cardId = useId();
  const xrefExtra = sendsXrefs ? xrefCount * XREF_CREDITS : 0;
  const inBatch = runSignal !== undefined;
  useEffect(() => {
    if (!inBatch) return;
    setBatchExtra(cardId, xrefExtra);
    return () => setBatchExtra(cardId, 0);
  }, [inBatch, cardId, xrefExtra]);

  // Show the price before anything is spent, on their own key only (tokens have a set price per size, shown on the
  // button, so there is nothing to look up). A failed lookup just hides it.
  useEffect(() => {
    setPrice(null);
    if (free || billing === "credits" || !prompt.trim() || !hasImages) return;
    const t = setTimeout(async () => {
      const q = await quoteImageGeneration(JSON.parse(requestKey));
      if (alive.current && q.ok) setPrice(q.estimatedCost);
    }, 400);
    return () => clearTimeout(t);
  }, [requestKey, free, billing, prompt, hasImages]);

  async function generate() {
    const runId = crypto.randomUUID();
    setRuns((l) => [{ id: runId, phase: "starting" as Phase }, ...l]);
    // Every press shows up in the tray at the bottom of the page.
    const tray = { key: crypto.randomUUID(), label: featureLabel(`image:${kind}`), prompt };
    reportGeneration({ ...tray, state: "generating" });
    // If the answer is lost (Safari in the background), find the job by this press's id instead of hanging. Writing the
    // prompt (and reading her sheets the first time) can take minutes on the platform's key, and the server allows 5,
    // so the wait does too; when the server gave up while the page stayed in view, History is checked for 30 s more.
    const clientRef = crypto.randomUUID();
    const started = await awaitOrRecover(startImageGeneration({ ...request, clientRef }), async () => {
      const r = await findGenerationByRef(clientRef);
      return r.generationId ? { ok: true as const, generationId: r.generationId, free: false } : null;
    }, { firstCheckMs: 20_000, timeoutMs: 5.5 * 60_000, afterFailMs: 30_000 }).catch((e: unknown): AiFailure => ({ ok: false, error: e instanceof Error ? e.message : "Couldn't start the image. Try again." }));
    if (!started.ok) {
      reportGeneration({ ...tray, state: "failed", error: tokenGate(started.error) });
      if (started.reason) reportModelRefused({ reason: started.reason, model: pageModel ?? null });
      // A card that already went away (a batch start after a new photo) leaves the message to the tray.
      if (started.redirectTo && alive.current) return router.push(started.redirectTo);
      return patchRun(runId, { phase: "failed", message: started.error });
    }
    // Started: its tokens are spent, so the header's count updates.
    reportGeneration({ ...tray, state: "generating", generationId: started.generationId });
    // Remembered for this tab, so a page the phone reloads (after switching apps) still shows the image.
    rememberGeneration({ generationId: started.generationId, key: tray.key, request: requestHash(requestKey), path: location.pathname, label: tray.label, prompt, startedAt: Date.now() });
    await follow(started.generationId, tray, runId);
  }

  /**
   * Checks the job until it finishes. A check that fails (the phone was asleep, the network dropped) is tried again,
   * and coming back to the tab or app checks at once. If this panel goes away, the tray keeps checking.
   */
  async function follow(generationId: string, tray: { key: string; label: string; prompt: string }, runId?: string) {
    const handOff = () => reportGeneration({ ...tray, state: "generating", generationId, detached: true });
    if (!alive.current) return handOff();
    // A page that was reloaded has no run for this job yet: make one.
    const id = runId ?? crypto.randomUUID();
    if (!runId) setRuns((l) => [{ id, phase: "running" as Phase }, ...l]);
    else patchRun(id, { phase: "running" });
    const deadline = Date.now() + MAX_POLLS * POLL_MS;
    let errors = 0;
    while (Date.now() < deadline) {
      await waitOrWake(POLL_MS);
      if (!alive.current) return handOff();
      let status: Awaited<ReturnType<typeof checkImageGeneration>>;
      try {
        status = await checkGeneration(generationId);
      } catch {
        continue; // Couldn't reach the server (asleep or offline): try again.
      }
      if (!status.ok) {
        // A real answer saying it can't be checked; give it a few tries in case it was a blip.
        if (++errors < 3) continue;
        forgetGeneration(generationId);
        reportGeneration({ ...tray, state: "failed", error: status.error });
        return patchRun(id, { phase: "failed", message: status.error });
      }
      errors = 0;
      if (status.state === "complete") {
        reportGeneration({ ...tray, state: "ready", url: status.url, downloadUrl: status.downloadUrl });
        patchRun(id, { phase: "done", result: { generationId, url: status.url, downloadUrl: status.downloadUrl } });
        router.refresh();
        return;
      }
      if (status.state === "failed") {
        forgetGeneration(generationId);
        reportGeneration({ ...tray, state: "failed", error: status.error });
        return patchRun(id, { phase: "failed", message: status.error });
      }
    }
    handOff();
    patchRun(id, { phase: "failed", message: "Still working on it. It will show up in the tray below and in History, under Images, when it's ready." });
  }

  // The page was reloaded (or this panel shown again) while a job it started was running or had just finished: pick
  // it back up and show the image.
  const resumed = useRef(false);
  useEffect(() => {
    // Waits for the remembered settings, so the request matches the one that was started.
    if (resumed.current || !loaded) return;
    resumed.current = true;
    const p = latestForRequest(requestHash(requestKey));
    if (!p) return;
    const tray = { key: p.key, label: p.label, prompt: p.prompt };
    reportGeneration({ ...tray, state: "generating", generationId: p.generationId });
    void follow(p.generationId, tray);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const busy = runs.some((r) => r.phase === "starting" || r.phase === "running");
  const anyDone = runs.some((r) => r.phase === "done");
  const result = runs.find((r) => r.result)?.result ?? null;
  const latest = runs[0];
  const ready = !!prompt.trim() && hasImages;

  // "Generate all": start when the signal goes up, unless this one is already running or done.
  const lastSignal = useRef(runSignal ?? 0);
  // The check runs when the timer fires, with the state of that moment (it may have been started by hand meanwhile).
  const runIfIdle = useRef(() => {});
  runIfIdle.current = () => {
    if (!busy && !anyDone && ready) void generate();
  };
  // The timer is deliberately not cleared when this card goes away: a batch the person confirmed keeps starting even
  // if they load a new photo or write new prompts meanwhile (the card is gone, so the tray follows those images).
  const batchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if ((runSignal ?? 0) === lastSignal.current) return;
    lastSignal.current = runSignal ?? 0;
    clearTimeout(batchTimer.current);
    batchTimer.current = setTimeout(() => runIfIdle.current(), runDelayMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runSignal]);
  // A fix starts straight away: the person already chose it.
  const started = useRef(false);
  useEffect(() => {
    if (!autoStart || started.current || !ready || !loaded) return;
    started.current = true;
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, ready, loaded]);
  // Tokens have a set price per size; an own key (Pro) shows the provider's quote instead.
  // On the pink button the token is drawn in the page's background colour, so it reads as a cut-out.
  const cost =
    billing === "credits" ? <TokenCost n={imageTokens(resolution, sendsXrefs ? xrefCount : 0)} onPink /> : price ? ` · about $${Number(price).toFixed(3)}` : "";
  const label = free ? `Generate my free image (${freeImagesLeft} left)` : <>{result ? "Regenerate" : actionLabel}{cost}</>;
  const settingsSummary = [
    (free ? "1k" : resolution).toUpperCase(),
    targetShape ? "Match photo" : aspectRatio,
    outputFormat.toUpperCase(),
    compactMobileSettings?.summary,
    showXref && xref ? "X refs on" : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className={`flex flex-col gap-3 border-t border-neutral-800 pt-3 ${compactMobileSettings ? "max-sm:border-0 max-sm:pt-0" : ""}`}>
      {compactMobileSettings && (
        <button
          type="button"
          aria-expanded={settingsOpen}
          aria-controls={settingsId}
          onClick={() => setSettingsOpen((open) => !open)}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-neutral-700/80 bg-neutral-950/60 px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:hidden"
        >
          <span className="min-w-0 flex-1 text-xs leading-snug">
            <span className="mr-2 font-semibold text-neutral-200">Settings</span>
            <span className="text-neutral-400">{settingsSummary}</span>
          </span>
          <svg viewBox="0 0 20 20" aria-hidden="true" className={`h-4 w-4 shrink-0 fill-none stroke-neutral-400 transition-transform ${settingsOpen ? "rotate-180" : ""}`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 7.5 5 5 5-5" />
          </svg>
        </button>
      )}
      <div id={compactMobileSettings ? settingsId : undefined} className={`flex flex-wrap items-center gap-2 text-sm ${compactMobileSettings && !settingsOpen ? "max-sm:hidden" : ""}`}>
        <label className="flex items-center gap-1.5 text-neutral-400">
          Size
          <select className={select} value={free ? "1k" : resolution} disabled={free} onChange={(e) => {
            const v = e.target.value as ImageResolution;
            setResolution(v);
            if (!lockedAspectRatio) writeLastSettings({ resolution: v });
          }}>
            {IMAGE_RESOLUTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        {!lockedAspectRatio && targetShape && <span className="text-neutral-400">Shape: same as the photo</span>}
        {!lockedAspectRatio && !targetShape && (
          <div className="flex items-center gap-1.5 text-neutral-400">
            Shape
            <AspectPicker
              value={chosenAspectRatio}
              onChange={(v) => {
                setAspectRatio(v);
                writeLastSettings({ aspectRatio: v });
              }}
            />
          </div>
        )}
        <label className="flex items-center gap-1.5 text-neutral-400">
          Format
          <select className={select} value={outputFormat} onChange={(e) => {
            const v = e.target.value as ImageOutputFormat;
            setOutputFormat(v);
            if (!lockedAspectRatio) writeLastSettings({ outputFormat: v });
          }}>
            <option value="jpeg">JPEG</option>
            <option value="png">PNG</option>
          </select>
        </label>
        {showXref && (
          <label className="flex items-center gap-1.5 text-neutral-400">
            <input type="checkbox" checked={xref} onChange={(e) => setXref(e.target.checked)} /> X references
            {billing === "credits" && <span className="text-xs text-neutral-500">(+{XREF_CREDITS} tokens a photo)</span>}
          </label>
        )}
        {compactMobileSettings?.extra && <div className="basis-full sm:hidden">{compactMobileSettings.extra}</div>}
      </div>
      {free && <p className="text-xs text-neutral-500">Your free image is made at 1k, and you can only make one.</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" className="max-sm:h-11 max-sm:w-full max-sm:text-[15px]" onClick={generate} disabled={(free && busy) || !ready}>
          {free && busy && <Spinner className="h-3.5 w-3.5" />}
          {free && busy ? "Generating..." : label}
        </Button>
        {busy && (
          <p className="text-xs text-neutral-500">
            {runs.filter((r) => r.phase === "starting" || r.phase === "running").length} generating. Each typically takes ~120 seconds and can't be cancelled once started; you can start another meanwhile.
          </p>
        )}
        {latest?.phase === "failed" && latest.message && <p role="alert" className="text-sm text-red-400">{latest.message}</p>}
        {busy && <div className="progress-indeterminate w-full basis-full" aria-hidden="true" />}
      </div>

      {runs.filter((run) => run.result).map((run) => { const result = run.result!; return (
        <div key={run.id} className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => viewImage({ url: result.url, downloadUrl: result.downloadUrl, prompt, title: featureLabel(`image:${kind}`), generated: true, generationId: result.generationId })}
            className="self-start rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
            aria-label="View full size"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result.url} alt="Generated" className="thumb max-h-96 w-auto max-w-full animate-pop-in cursor-zoom-in ring-1 ring-white/10 shadow-[0_20px_50px_-25px_rgb(0_0_0/0.9)]" />
          </button>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <DownloadLink href={result.downloadUrl} className="font-semibold text-brand-400 underline-offset-4 transition-colors hover:text-brand-300 hover:underline">Download</DownloadLink>
            <button type="button" onClick={() => openHistory("images")} className="text-neutral-400 underline-offset-4 transition-colors hover:text-neutral-100 hover:underline">All images</button>
            <span className="flex items-center gap-1.5 text-xs text-neutral-500">
              Kept for {GENERATION_RETENTION_HOURS} hours
              <InfoTip label="About expiry">Generated images are deleted {GENERATION_RETENTION_HOURS} hours after they are created. Download any you want to keep.</InfoTip>
            </span>
          </div>
          {renderActions?.(result)}
          {/* Any generated image of a character can be pinned to her reference photos (sheets have their own Save). */}
          {characterId && kind !== "reference_sheet" && <PinToReferences generationId={result.generationId} characterId={characterId} />}
          {/* A "Check likeness" button under every generated image of a character; it runs only when pressed (it spends their key). */}
          {!free && checkLikeness && characterId && kind !== "reference_sheet" && (
            <LikenessPanel characterId={characterId} image={{ generationId: result.generationId }} original={compareTo} frame={meta?.frame} sourceUrl={result.url} />
          )}
        </div>
      ); })}

    </div>
  );
}

interface LastSettings {
  resolution?: ImageResolution;
  aspectRatio?: ImageAspectRatio;
  outputFormat?: ImageOutputFormat;
}
/** The shape a card starts on when nothing was chosen before (and the target photo gives none). */
const DEFAULT_ASPECT_RATIO: ImageAspectRatio = "2:3";
/** The size, shape and format last chosen, for every page, kept in this browser. */
const LAST_SETTINGS_KEY = "ms.genSettings";
const SETTINGS_EVENT = "modelspawn:gen-settings";
function readLastSettings(): LastSettings | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_SETTINGS_KEY) || "null");
  } catch {
    return null;
  }
}
function writeLastSettings(v: LastSettings) {
  try {
    localStorage.setItem(LAST_SETTINGS_KEY, JSON.stringify({ ...readLastSettings(), ...v }));
    window.dispatchEvent(new Event(SETTINGS_EVENT));
  } catch {
    // Private windows can refuse storage; each card then starts on the defaults.
  }
}

/**
 * The size for every image on the page at once, beside "Generate all" (and Art to Real's Make Real). It saves the size
 * as the last-chosen one, which every card on the page (and in other tabs) picks up at once; a card can still be
 * changed on its own afterwards.
 */
export function BatchSizeToggle({ className }: { className?: string }) {
  const size = useBatchSize();
  return (
    <div role="radiogroup" aria-label="Size for every image" className={`inline-flex items-center gap-0.5 rounded-full border border-neutral-700/80 bg-neutral-950/60 p-0.5 ${className ?? ""}`}>
      <span className="pl-2 pr-1 text-xs text-neutral-400">Size</span>
      {IMAGE_RESOLUTIONS.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={size === r}
          title={`${r} · ${IMAGE_CREDITS[r]} tokens an image`}
          onClick={() => writeLastSettings({ resolution: r })}
          className={`rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 max-sm:px-3 max-sm:py-1.5 ${
            size === r ? "bg-gradient-to-b from-brand-400 to-brand-600 text-white" : "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
          }`}
        >
          {r}
        </button>
      ))}
    </div>
  );
}

/** The size every card on the page uses (the last one chosen), kept up to date when it changes anywhere. */
export function useBatchSize(): ImageResolution {
  const [size, setSize] = useState<ImageResolution>(IMAGE_RESOLUTIONS[0] as ImageResolution);
  useEffect(() => {
    const read = () => setSize(batchSizeNow());
    read();
    window.addEventListener(SETTINGS_EVENT, read);
    return () => window.removeEventListener(SETTINGS_EVENT, read);
  }, []);
  return size;
}

/** The size chosen right now (read at the moment of a click). */
export function batchSizeNow(): ImageResolution {
  const r = readLastSettings()?.resolution;
  return r && (IMAGE_RESOLUTIONS as readonly string[]).includes(r) ? r : (IMAGE_RESOLUTIONS[0] as ImageResolution);
}

// X reference tokens of every card a "Generate all" button would start, by card (cards add and remove themselves).
const batchExtras = new Map<string, number>();
const batchListeners = new Set<() => void>();
let batchExtraTotal = 0;
function setBatchExtra(card: string, tokens: number) {
  if ((batchExtras.get(card) ?? 0) === tokens) return;
  if (tokens) batchExtras.set(card, tokens);
  else batchExtras.delete(card);
  batchExtraTotal = [...batchExtras.values()].reduce((a, b) => a + b, 0);
  batchListeners.forEach((l) => l());
}
const subscribeBatchExtra = (l: () => void) => {
  batchListeners.add(l);
  return () => batchListeners.delete(l);
};
/** The X reference tokens all the page's batch cards would add, live. */
const useBatchExtra = () => useSyncExternalStore(subscribeBatchExtra, () => batchExtraTotal, () => 0);

/** Tokens for n images at the chosen size, plus the X reference photos the cards will send. */
export const batchTokens = (n: number, size: ImageResolution = batchSizeNow(), extra = batchExtraTotal) => n * IMAGE_CREDITS[size] + extra;

/**
 * The estimated total on a "Generate all" button: n images at the chosen size, in tokens. Shown only when images are
 * paid with tokens (on someone's own key each card shows its own provider price instead).
 */
export function BatchCost({ n }: { n: number }) {
  const size = useBatchSize();
  const extra = useBatchExtra();
  const { billing = "credits" } = useApp();
  if (billing !== "credits" || n < 1) return null;
  return <TokenCost n={batchTokens(n, size, extra)} onPink />;
}

/**
 * A "Generate all" button that asks on the page before it starts. Not window.confirm: Safari on iPhone can stop showing
 * browser pop-ups on a page (for example after going back to it), and confirm() then answers "no" at once without
 * showing anything, so the button silently did nothing. Put it in a flex-wrap row: the question opens on its own line.
 */
export function BatchStartButton({
  n,
  question,
  onStart,
  confirm = true,
  size,
  className,
  children,
}: {
  /** How many images it starts. */
  n: number;
  /** The question, read when the button is pressed (the totals can change while the page is open). */
  question: () => string;
  onStart: () => void;
  /** false starts at once (one image needs no question). */
  confirm?: boolean;
  size?: "sm" | "default";
  className?: string;
  children: React.ReactNode;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [started, setStarted] = useState<string | null>(null);
  const clear = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(clear.current), []);
  const start = () => {
    setAsking(null);
    onStart();
    setStarted(n > 1 ? `Starting ${n} images, one every ${GENERATE_STAGGER_MS / 1000} seconds. Each one shows its progress under its prompt.` : "Starting.");
    clearTimeout(clear.current);
    clear.current = setTimeout(() => setStarted(null), n * GENERATE_STAGGER_MS + 4000);
  };
  return (
    <>
      <Button type="button" size={size} className={className} aria-expanded={confirm ? !!asking : undefined} onClick={() => (confirm ? setAsking((q) => (q ? null : question())) : start())}>
        {children}
      </Button>
      {asking && (
        <div role="alertdialog" aria-label="Start them all?" className="flex w-full basis-full flex-col gap-3 rounded-xl border border-brand-500/40 bg-neutral-950/80 p-3 text-sm sm:min-w-[22rem]">
          <p className="text-neutral-200">{asking}</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" autoFocus onClick={start} className="max-sm:h-11 max-sm:flex-1 max-sm:text-[15px]">
              Start {n}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setAsking(null)} className="max-sm:h-11 max-sm:flex-1 max-sm:text-[15px]">
              Cancel
            </Button>
          </div>
        </div>
      )}
      {started && !asking && (
        <p role="status" className="basis-full text-xs text-neutral-400">
          {started}
        </p>
      )}
    </>
  );
}

/** The "Generate all" question, with the estimated total when images are paid with tokens. */
export function batchConfirmText(n: number, what: string, billing: string | undefined): string {
  const xrefs = batchExtraTotal ? `, including ${batchExtraTotal.toLocaleString("en-US")} for X reference photos` : "";
  const cost = (billing ?? "credits") === "credits" ? ` That's about ${batchTokens(n).toLocaleString("en-US")} tokens at ${batchSizeNow()}${xrefs}.` : "";
  return `Generate all ${n} ${what}? They start one every 5 seconds.${cost} Each one's price is also on its own button.`;
}
