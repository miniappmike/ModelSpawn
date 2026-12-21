"use client";

import { usageChanged, viewImage } from "@/lib/panel-events";
import { XREF_CREDITS } from "@/lib/plans";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BatchCost, BatchSizeToggle, BatchStartButton, batchConfirmText, GenerateImage } from "@/components/generate-image";
import { AttachStrip, TaggedPrompt } from "@/components/attach-strip";
import { TagTextarea } from "@/components/tag-textarea";
import { CopyOpen } from "@/components/copy-open";
import { useApp, useGeneration } from "@/components/app-context";
import { InfoTip } from "@/components/info-tip";
import { uploadImage } from "@/components/image-slot";
import { ImageDrop, RemoveButton } from "@/components/image-drop";
import { useToast } from "@/components/toast";
import { clipboardImages, usePasteTarget } from "@/components/paste-router";
import { deleteOutfit, extractOutfit, recoverInjectPrompts, saveOutfit, warmSheetPack, writeInjectStandalone } from "@/app/(app)/inject/actions";
import { awaitOrRecover } from "@/lib/recoverable";
import { liveText, streamInjectPrompts } from "@/lib/inject-stream";
import type { AiFailure } from "@/lib/ai/failure";
import type { StandalonePrompt } from "@/lib/inject-standalone";
import type { SavedOutfit } from "@/lib/outfits";
import { INJECT_DEFAULTS, MAX_VERSIONS, metaForRun, readEditTarget, writeEditTarget, type InjectMeta, type InjectOptionsInput } from "@/lib/inject-meta";
import { closestAspectRatio } from "@/lib/aspect";
import { glideTo } from "@/lib/scroll-to";
import { staggerDelay, WRITE_STAGGER_MS } from "@/lib/stagger";
import type { ImageAspectRatio } from "@/lib/ai/providers/types";
import { segItem, segTrack } from "@/components/ui/segmented";
import { CharacterPicker } from "@/components/character-picker";
import { GroupAdd } from "@/components/group-add";
import { MobileSheet } from "@/components/mobile-sheet";
import { PasteIcon, RetryIcon, SlidersIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { readClipboardImages } from "@/lib/clipboard";
import { tokenGate } from "@/components/out-of-tokens";
import { getDraftFiles, putDraftFiles, readDraft, useDraftState, writeDraft } from "@/lib/drafts";

const RECREATE_HINT = "is recommended, the better option: a new image of her is made from her sheets in the photo's scene, pose and style, so her likeness comes out best.";
const SWAP_HINT = "works best when the woman in the target photo has a body like hers. If the bodies are very different, it can keep some of the target's body shape.";

const MAX_TARGETS = 10;
const OPTIONS_KEY = "ms.injectOptions";
/** Write only: prompts to paste into another generator instead of Generate buttons. Remembered per browser. */
const WRITE_ONLY_KEY = "ms.injectWriteOnly";
const select = "h-10 w-full rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-3 text-sm";

/** The one Outfit menu: each choice sets the three outfit options together, so they can't contradict each other. */
const OUTFIT_CHOICES = {
  match: { label: "Same as the photo", set: { ward: "match", newOutfit: false, recolor: false } },
  recolor: { label: "Same outfit, new colours", set: { ward: "match", newOutfit: false, recolor: true } },
  new: { label: "A new outfit", set: { ward: "match", newOutfit: true, recolor: false } },
  signature: { label: "Her signature style", set: { ward: "signature", newOutfit: false, recolor: false } },
  extracted: { label: "An outfit I choose", set: { ward: "extracted", newOutfit: false, recolor: false } },
} as const;
type OutfitChoice = keyof typeof OUTFIT_CHOICES;
const outfitChoice = (o: { ward: string; newOutfit: boolean; recolor: boolean }): OutfitChoice =>
  o.newOutfit ? "new" : o.ward === "match" ? (o.recolor ? "recolor" : "match") : (o.ward as OutfitChoice);

export interface InjectCharacter {
  id: string;
  name: string;
  ready: boolean;
  /** A saved profile; without one the prompts can only describe her from the sheet's words. */
  hasProfile: boolean;
  /** Her picture in the character picker. */
  photo?: string | null;
  /** Her sheets and photos (labels), so a card can say what Generate sends with the prompt. */
  refOptions?: { id: string; label: string }[];
}

/** What Generate here sends with an Inject prompt: her face and body sheets, or up to 3 photos without a sheet. */
function sentRefs(c: InjectCharacter | undefined, first = 1): string[] {
  const all = c?.refOptions ?? [];
  const sheets = all.filter((r) => r.id === "face_sheet" || r.id === "body_sheet");
  return (sheets.length ? sheets : all.slice(0, 3)).map((r, i) => `@image${i + first} ${r.label.toLowerCase()}`);
}

interface Version {
  text: string;
  fixed: string[];
  tags: string[];
  meta: InjectMeta;
  /** Its History entry, so History can open the image made from it. */
  historyId?: string | null;
}

interface Target {
  id: string;
  file: File;
  preview: string;
  path?: string;
  /** The model ratio closest to this photo; the shape the page starts on. */
  ratio?: ImageAspectRatio;
  status?: string;
  state?: "queued" | "busy" | "done" | "error";
  /** The character the versions were written for, so Generate uses the same one if the picker changes. */
  characterId?: string;
  /** A copy cleaned of overlays (kept, so turning the option off goes back to the original). */
  clean?: { path: string; removed: string[] };
  /** The photo the versions were written for (the cleaned copy when cleaning was on). */
  writtenPath?: string;
  versions?: (Version | null)[];
  /** The prompt so far, while the model is writing it. */
  live?: string;
}

type Options = Required<Omit<InjectOptionsInput, "count">> & { count: number };

function loadOptions(): Options {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) || "{}");
    const o: Options = { ...INJECT_DEFAULTS, ...saved, who: "", extra: saved.extra ?? "" };
    // Combinations saved before the single Outfit menu (say, signature style with recolour) settle on one choice.
    return { ...o, ...OUTFIT_CHOICES[outfitChoice(o)].set };
  } catch {
    return { ...INJECT_DEFAULTS };
  }
}

/** Clean-up for one target over a plain request (not a server action, which would hold up the page's other actions), given up on after 100 seconds (or at Stop) so the original photo is used instead. */
async function cleanViaRoute(path: string, stopped: AbortSignal): Promise<{ ok: true; path: string; removed: string[] } | { ok: false; redirectTo?: string; error?: string }> {
  // Ends at Stop or after 100 seconds (by hand, since AbortSignal.any is missing on older iPhones).
  const ends = new AbortController();
  const timer = setTimeout(() => ends.abort(), 100_000);
  const onStop = () => ends.abort();
  stopped.addEventListener("abort", onStop);
  try {
    const res = await fetch("/api/inject/clean", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }), signal: ends.signal });
    return await res.json();
  } catch {
    return { ok: false, error: "Clean-up took too long, so the original photo is used." };
  } finally {
    clearTimeout(timer);
    stopped.removeEventListener("abort", onStop);
  }
}

export function InjectWriter({ characters, outfits: initialOutfits = [], initialCharacterId }: { characters: InjectCharacter[]; outfits?: SavedOutfit[]; initialCharacterId?: string }) {
  const router = useRouter();
  // Goes up by one each time "Generate all" is pressed; every prompt that hasn't been generated yet starts, one every few seconds.
  const [runAll, setRunAll] = useState(0);
  const { billing } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const { toast, show } = useToast();
  // Who is picked comes back if the phone closes the app (see src/lib/drafts.ts); a link that names her wins.
  const [characterId, setCharacterId] = useDraftState("inject.character", initialCharacterId ?? characters.find((c) => c.ready)?.id ?? characters[0].id, {
    skip: !!initialCharacterId,
    decode: (v) => (characters.some((c) => c.id === v) ? (v as string) : null),
  });
  // Group photo mode: the other characters added under the picker (see GroupAdd).
  const [xref, setXref] = useDraftState<boolean>("inject.xref", false);
  const [groupIds, setGroupIds] = useDraftState<string[]>("inject.group", [], {
    decode: (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && characters.some((c) => c.id === x)) : null),
  });
  const [targets, setTargets] = useState<Target[]>([]);
  // Opens a target full size in the site's viewer; the arrow keys (or a swipe) step through all the targets.
  const viewTarget = (url: string) => {
    const shot = (t: Target, i: number) => ({ url: t.preview, title: targets.length > 1 ? `Target ${i + 1} of ${targets.length}` : "Target" });
    const i = Math.max(0, targets.findIndex((t) => t.preview === url));
    viewImage({ ...(targets[i] ? shot(targets[i], i) : { url, title: "Target" }), gallery: targets.map(shot) });
  };
  const [o, setO] = useState<Options>({ ...INJECT_DEFAULTS });
  const [editTarget, setEditTarget] = useState(false);
  // Prompts edited by hand, by card. `base` is the written text it was edited from, so a new write drops the edit.
  const [promptEdits, setPromptEdits] = useState<Record<string, { base: string; text: string }>>({});
  const generation = useGeneration();
  const [writeOnlyChoice, setWriteOnly] = useState(false);
  // Without image generation turned on, every prompt is written to paste into a generator.
  const writeOnly = !generation || writeOnlyChoice;
  // Write only: each target's finished prompts, for the versions and settings they were made from.
  const [standalone, setStandalone] = useState<Record<string, { key: string; prompts?: StandalonePrompt[]; error?: string }>>({});
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ text: string; good: boolean }>();
  const [extracting, setExtracting] = useState(false);
  const [outfits, setOutfits] = useState<SavedOutfit[]>(initialOutfits);
  const [outfitName, setOutfitName] = useState("");
  const [outfitPhoto, setOutfitPhoto] = useState<string>();
  // The outfit's words show once there are some, or when the person chooses to type them.
  const [describeOutfit, setDescribeOutfit] = useState(false);
  // Phones: the options live in a bottom sheet.
  const [sheet, setSheet] = useState(false);
  // Which layout is showing, so the prompt controls render once: in the sheet on a phone, beside the button otherwise.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [pasteError, setPasteError] = useState<string>();
  const stop = useRef(false);
  // Dropped by Stop: the writes and clean-ups in flight end at once instead of running on to the end.
  const abort = useRef<AbortController | null>(null);
  const rerunAfter = useRef(false);
  const lastRunFor = useRef<string | null>(null);
  const targetsRef = useRef(targets);
  targetsRef.current = targets;

  // The photos added and the prompts written for them come back after a reload too: the photos are kept in the
  // browser (IndexedDB), what was written for each one in a draft. A photo that was still being written when the page
  // went away comes back without prompts (anything the server finished is in the Library's Prompts tab).
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    void (async () => {
      const files = await getDraftFiles("inject");
      const kept = readDraft<Partial<Target>[]>("inject.targets") ?? [];
      if (files.length) {
        setTargets((cur) =>
          cur.length
            ? cur
            : files.slice(0, MAX_TARGETS).map(({ id, file }) => ({ ...(kept.find((k) => k.id === id) ?? {}), id, file, preview: URL.createObjectURL(file) })),
        );
      }
      setRestored(true);
    })();
  }, []);
  const targetIds = targets.map((t) => t.id).join(",");
  useEffect(() => {
    if (restored) void putDraftFiles("inject", targetsRef.current.map(({ id, file }) => ({ id, file })));
  }, [restored, targetIds]);
  useEffect(() => {
    if (!restored || running) return;
    writeDraft(
      "inject.targets",
      targets.length
        ? targets.map((t) => {
            const done = t.state === "done" && !!t.versions;
            return { id: t.id, path: t.path, ratio: t.ratio, clean: t.clean, ...(done ? { state: t.state, status: t.status, characterId: t.characterId, writtenPath: t.writtenPath, versions: t.versions } : {}) };
          })
        : null,
    );
  }, [restored, running, targets]);

  const character = characters.find((c) => c.id === characterId)!;
  const hasSheet = (c: InjectCharacter) => !!c.refOptions?.some((r) => r.id === "face_sheet" || r.id === "body_sheet");
  const groupOn = !writeOnly && groupIds.some((id) => id !== characterId);

  // Saved choices come back on the next visit; "which person" is per photo, so it starts empty.
  useEffect(() => {
    setO(loadOptions());
    setEditTarget(readEditTarget());
    try {
      setWriteOnly(localStorage.getItem(WRITE_ONLY_KEY) === "1");
    } catch {
      // Starts on Generate here in a private window.
    }
  }, []);
  useEffect(() => {
    try {
      const { who: _w, ...keep } = o;
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(keep));
    } catch {
      // Not saved in a private window; the page still works.
    }
  }, [o]);

  const set = <K extends keyof Options>(k: K, v: Options[K]) => setO((x) => ({ ...x, [k]: v }));
  const update = (id: string, patch: Partial<Target>) => setTargets((t) => t.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  // Her sheet is read once in the background when she is picked, so the first prompt doesn't wait for it.
  useEffect(() => {
    if (character.ready) void warmSheetPack(characterId);
  }, [characterId, character.ready]);

  function addFiles(files: FileList | File[] | null) {
    if (!files?.length) return;
    const room = MAX_TARGETS - targets.length;
    const added = Array.from(files)
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, room)
      .map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }));
    setTargets((t) => [...t, ...added]);
    for (const t of added) {
      const img = new Image();
      img.onload = () => update(t.id, { ratio: closestAspectRatio(img.naturalWidth, img.naturalHeight) });
      img.src = t.preview;
    }
  }

  async function pasteFromClipboard() {
    try {
      addFiles(await readClipboardImages());
      setPasteError(undefined);
    } catch (e) {
      setPasteError(e instanceof Error ? e.message : "Couldn't paste.");
    }
  }

  // Ctrl+V anywhere on the page (not while typing) adds the copied photo as a target: the box is the page's paste target.
  const targetBox = useRef<HTMLElement>(null);
  usePasteTarget(targetBox, (f) => addFiles(f), running);

  async function ensureUploaded(t: Target): Promise<string | null> {
    if (t.path) return t.path;
    try {
      const path = await uploadImage(t.file, "target");
      update(t.id, { path });
      return path;
    } catch (e) {
      update(t.id, { state: "error", status: e instanceof Error ? e.message : "Upload failed" });
      return null;
    }
  }

  /**
   * Writes the prompts for every target, or with `only` for that one target (Retry target): the other targets and
   * this one's written versions stay as they are, and only its unwritten versions are filled in. With `fresh` too
   * (Rewrite on a finished card), all of that target's versions are written again and replace the old ones.
   */
  async function run(only?: string, fresh = false) {
    if (running) return;
    const list = only ? targetsRef.current.filter((t) => t.id === only) : targetsRef.current;
    if (!list.length || !character.ready) return;
    setRunning(true);
    stop.current = false;
    const stopped = new AbortController();
    abort.current = stopped;
    rerunAfter.current = false;
    if (!only) {
      lastRunFor.current = characterId;
      setSummary(undefined);
      setTargets((t) => t.map((x) => ({ ...x, state: "queued", status: "Waiting…", versions: undefined })));
    }
    const n = list.length;
    let done = 0;
    let stoppedBecause = "";
    // Retry target: the retried target's versions, so the page's "N of M prompts written" can be counted again.
    let retried: (Version | null)[] | undefined;
    const work = async (t: (typeof list)[number], i: number): Promise<void> => {
      if (stop.current) {
        update(t.id, { state: "error", status: "Skipped." });
        return;
      }
      update(t.id, { state: "busy", status: o.count > 1 ? `Writing ${o.count} versions in one call…` : "Reading the target image…" });
      const uploaded = await ensureUploaded(t);
      if (!uploaded) return;
      let path = uploaded;
      if (o.clean) {
        // Cleaned once and reused on later runs; if cleaning fails the original is used.
        let clean = t.clean;
        if (!clean) {
          update(t.id, { status: "Cleaning up overlays…" });
          const c = await cleanViaRoute(uploaded, stopped.signal);
          if (stopped.signal.aborted) return void update(t.id, { state: "error", status: "Stopped." });
          if (c.ok) {
            clean = { path: c.path, removed: c.removed };
            update(t.id, { clean });
          } else if (c.redirectTo) {
            stop.current = true;
            return void router.push(c.redirectTo);
          }
        }
        if (clean) path = clean.path;
        update(t.id, { status: o.count > 1 ? `Writing ${o.count} versions in one call…` : "Reading the target image…" });
      }
      // On a phone the answer can be lost while Safari is in the background; the server still saves the prompts to
      // History, so they are picked up from there when the page comes back.
      const since = new Date().toISOString();
      // The words appear in the card as they are written (updated once per frame, not per piece).
      let raw = "";
      let frame = 0;
      const onDelta = (d: string) => {
        raw += d;
        if (frame) return;
        // Redrawn about 6 times a second, not every frame: with a long list of cards every redraw is costly.
        frame = window.setTimeout(() => {
          frame = 0;
          update(t.id, { live: raw });
        }, 160);
      };
      const res = await awaitOrRecover(
        streamInjectPrompts({ characterId, targetPath: path, options: { ...o, swap: editTarget && !groupOn }, ...(groupOn ? { groupIds } : {}) }, onDelta, stopped.signal),
        async () => {
          const r = await recoverInjectPrompts({ characterId, targetPath: path, since, count: o.count });
          return r.ok && r.result ? { ok: true as const, ...r.result } : null;
        },
        // The server gives up at 5 minutes. A connection the server closed with no answer while the page was in
        // view won't be saved later, so History is checked for half a minute, not the whole wait.
        { signal: stopped.signal, timeoutMs: 5.5 * 60_000, afterFailMs: 30_000 },
      ).catch((e: unknown): AiFailure => ({ ok: false, error: e instanceof Error ? e.message : "Couldn't write the prompts. Try again." }));
      if (frame) clearTimeout(frame);
      update(t.id, { live: undefined });
      usageChanged();
      if (stopped.signal.aborted) return void update(t.id, { state: "error", status: "Stopped." });
      if (!res.ok) {
        if (res.redirectTo) {
          stop.current = true;
          return void router.push(res.redirectTo);
        }
        update(t.id, { state: "error", status: tokenGate(res.error) });
        if (res.stop) {
          stop.current = true;
          stoppedBecause = res.error;
        }
        return;
      }
      // A retry keeps the versions already written (same count, same character, same photo) and fills in the rest.
      const before = only ? targetsRef.current.find((x) => x.id === t.id) : undefined;
      const keep = !fresh && before?.versions?.length === res.versions.length && before.characterId === characterId && before.writtenPath === path ? before.versions : undefined;
      const versions = keep ? keep.map((v, k) => v ?? res.versions[k]) : res.versions;
      const written = versions.filter(Boolean).length;
      done += written;
      if (only) retried = versions;
      update(t.id, {
        state: "done",
        characterId,
        writtenPath: path,
        versions,
        status: res.truncated ? "Cut short. Try fewer versions or the Short style." : written < versions.length ? "Some versions were not written. Press Retry target to write them again." : "Done.",
      });
      if (n > 1) setSummary({ text: `Target ${i + 1} of ${n} done…`, good: true });
    };
    // Two targets at a time: one is being cleaned or read while the other is written, so ten photos don't wait in a
    // single line. The second starts a moment after the first, and the calls stay inside the rate limit.
    let next = 0;
    const worker = async (delay: number) => {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      while (next < n) {
        const i = next++;
        await work(list[i], i);
      }
    };
    await Promise.all([worker(0), worker(WRITE_STAGGER_MS)]);
    if (only) {
      setRunning(false);
      router.refresh();
      if (stoppedBecause) setSummary({ text: `Stopped: ${stoppedBecause}`, good: false });
      else if (retried) {
        // Counted over every target, with this one's new versions (the state may not have caught up yet).
        const all = targetsRef.current.filter((t) => t.state).map((t) => (t.id === only ? retried : t.versions));
        const total = all.reduce((sum, v) => sum + (v?.length || o.count), 0);
        const written = all.reduce((sum, v) => sum + (v?.filter(Boolean).length ?? 0), 0);
        setSummary({ text: total > 1 ? `${written} of ${total} prompts written.` : "Done.", good: written > 0 });
      }
      return;
    }
    const total = n * o.count;
    setSummary({
      text: (total > 1 ? `${done} of ${total} prompts written.` : done ? "Done." : "No prompt was produced.") + (stoppedBecause ? ` Stopped early: ${stoppedBecause}` : ""),
      good: done > 0,
    });
    setRunning(false);
    router.refresh();
    // Once the cards have rendered, glide down to the first Generate button (about a second; see glideTo).
    if (done > 0) {
      glide.current();
      setTimeout(() => {
        const anchor = document.querySelector("[data-generate-anchor]");
        if (anchor) glide.current = glideTo(anchor, 1000);
      }, 250);
    }
  }
  const glide = useRef<() => void>(() => {});

  /** Clear targets: every target photo goes, with the prompts written for it, after one check. */
  function clearTargets() {
    const n = targetsRef.current.length;
    if (!n || running) return;
    if (!window.confirm(n === 1 ? "Remove the target photo and its prompts?" : `Remove all ${n} target photos and their prompts?`)) return;
    setTargets([]);
    setSummary(undefined);
    setStandalone({});
    setPromptEdits({});
    lastRunFor.current = null;
  }

  // Picking a different character after prompts were written rewrites them for her (artifact autoRewrite).
  useEffect(() => {
    if (!lastRunFor.current || lastRunFor.current === characterId || !character.ready) return;
    if (!targetsRef.current.some((t) => t.versions?.length)) return;
    show(`Rewriting the prompts for ${character.name}…`);
    if (running) {
      stop.current = true;
      rerunAfter.current = true;
      abort.current?.abort();
      return;
    }
    const timer = setTimeout(() => void run(), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId]);
  useEffect(() => {
    if (!running && rerunAfter.current) {
      rerunAfter.current = false;
      const timer = setTimeout(() => void run(), 300);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  /** An outfit photo is read into words once, and those words go into every prompt as the outfit she wears. */
  async function readOutfit(file: File) {
    setOutfitPhoto(URL.createObjectURL(file));
    setExtracting(true);
    let res: Awaited<ReturnType<typeof extractOutfit>>;
    try {
      res = await extractOutfit({ imagePath: await uploadImage(file, "target") });
    } catch (e) {
      res = { ok: false, error: e instanceof Error ? e.message : "Upload failed" };
    }
    setExtracting(false);
    if (!res.ok) {
      setOutfitPhoto(undefined);
      if ("redirectTo" in res && res.redirectTo) return router.push(res.redirectTo);
      return show(tokenGate(res.error));
    }
    usageChanged();
    setO((x) => ({ ...x, exText: res.text, ...OUTFIT_CHOICES.extracted.set }));
    show("Outfit read. Every prompt will dress her in it.");
  }

  const results = targets.filter((t) => t.state);

  // Write only: what each target's finished prompts depend on. When any of it changes, they're made again.
  const standaloneKey = (t: Target) =>
    JSON.stringify([t.characterId ?? characterId, editTarget ? (t.writtenPath ?? t.path ?? null) : null, (t.versions ?? []).map((v) => v && [v.text, v.meta])]);
  const pendingKey = writeOnly ? results.filter((t) => t.state === "done" && t.versions?.some(Boolean)).map((t) => t.id + standaloneKey(t)).join("|") : "";
  useEffect(() => {
    if (!writeOnly) return;
    for (const t of targetsRef.current) {
      if (t.state !== "done" || !t.versions?.some(Boolean)) continue;
      const key = standaloneKey(t);
      if (standalone[t.id]?.key === key) continue;
      // Group photos are only made here, so they have no prompt to copy.
      const written = t.versions.map((v, i) => (v && !v.meta.group ? i : -1)).filter((i) => i >= 0);
      if (!written.length) continue;
      const target = editTarget ? (t.writtenPath ?? t.path ?? null) : null;
      setStandalone((s) => ({ ...s, [t.id]: { key } }));
      void writeInjectStandalone({
        characterId: t.characterId ?? characterId,
        targetPath: target,
        cleaned: !!target && !!t.clean && target === t.clean.path,
        versions: written.map((i) => ({ text: t.versions![i]!.text, meta: t.versions![i]!.meta })),
      }).then((r) => {
        // Prompts placed back at their version numbers; an unwritten version has none.
        const prompts: StandalonePrompt[] = [];
        if (r.ok) written.forEach((vi, j) => (prompts[vi] = r.prompts[j]));
        if (!r.ok) tokenGate(r.error);
        setStandalone((s) => (s[t.id]?.key === key ? { ...s, [t.id]: r.ok ? { key, prompts } : { key, error: r.error } } : s));
      });
    }
    // Runs when a target's versions or the settings they depend on change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, editTarget]);

  // Two choices, each with its own label: where the image is made, and what happens to the target photo. Under Options
  // on a phone, beside the button otherwise.
  const saveWriteOnly = (w: boolean) => {
    setWriteOnly(w);
    try {
      localStorage.setItem(WRITE_ONLY_KEY, w ? "1" : "0");
    } catch {
      // Not remembered in a private window.
    }
  };
  const chooseEdit = (on: boolean) => {
    if (on === editTarget) return;
    if (on && !window.confirm("Edit the photo sends the target photo itself to the image model and changes it. Only use photos you took or have the rights to, never a real person without their consent. It works best when the target's body is like hers. Continue?")) return;
    setEditTarget(on);
    writeEditTarget(on);
    // A short swap brief can't be recreated from (it describes no scene), so say what to do.
    if (targetsRef.current.some((t) => t.versions?.some(Boolean))) show(on ? "Press Write prompts again to get the short swap prompt with the camera and pose." : "Press Write prompts again: Recreate needs the full scene written.");
  };
  // The picked option's `hint`, if it has one, shows as a note under the choice.
  const choice = (label: string, value: boolean, options: [boolean, string, string?][], onPick: (v: boolean) => void, tip?: ReactNode) => {
    const idFor = (v: boolean) => `${label.replace(/\W+/g, "-")}-hint-${v}`;
    const notes = options.filter(([v, , hint]) => hint && v === value);
    return (
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-xs font-medium text-neutral-400">{label}{tip}</span>
        <div role="radiogroup" aria-label={label} className={segTrack}>
          {options.map(([v, text, hint]) => (
            <button key={String(v)} type="button" role="radio" aria-checked={value === v} aria-describedby={hint && notes.some((n) => n[0] === v) ? idFor(v) : undefined} onClick={() => onPick(v)} className={segItem(value === v)}>
              {text}
            </button>
          ))}
        </div>
        {notes.map(([v, text, hint]) => (
          <p key={String(v)} id={idFor(v)} className="max-w-xs rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs leading-snug text-neutral-300">
            <span className="font-semibold text-brand-400">{text}</span> {hint}
          </p>
        ))}
      </div>
    );
  };
  const controls = (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
      {generation && choice("Make the image", writeOnly, [[false, "Here"], [true, "Elsewhere (copy prompts)"]], saveWriteOnly)}
      {groupOn ? (
        <p className="max-w-xs text-xs text-neutral-400">Group photo: the target is recreated from every woman&apos;s reference sheets (the photo itself isn&apos;t sent).</p>
      ) : choice(
        "Target photo",
        editTarget,
        [[false, "Recreate it", RECREATE_HINT], [true, "Swap into photo", SWAP_HINT]],
        chooseEdit,
        <InfoTip label="Recreate or edit">
          Recreate it (the default, and the better option): the photo only guides the prompt, and a new image of her is made from her sheets in a similar scene, pose and style. Swap into photo: the photo itself is sent after her sheets (face sheet, body sheet, then the photo) with a short prompt: replace the person, keep everything else, plus the camera angle, lens and pose read from the photo, and the Pose and Outfit options. Only for photos you have the rights to. You can switch after writing.
        </InfoTip>,
      )}
    </div>
  );

  return (
    <div className="mt-5 flex flex-col gap-4 max-sm:mt-4">
      {/* Phones: a paste box (long-press, Paste) with the options button beside it, like a search bar. */}
      <div className="flex h-12 items-center gap-2 rounded-2xl border border-neutral-800 bg-neutral-900 pl-4 pr-1.5 transition-colors focus-within:border-brand-500/70 sm:hidden">
        <PasteIcon className="h-5 w-5 shrink-0 text-neutral-500" />
        <input
          aria-label="Paste a target photo"
          placeholder="Long-press here to paste a photo"
          inputMode="none"
          value=""
          onChange={() => {}}
          onPaste={(e) => {
            e.preventDefault();
            addFiles(e.clipboardData.files);
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
        />
        <button type="button" aria-label="Options" onClick={() => setSheet(true)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-900 transition-transform active:scale-95">
          <SlidersIcon className="h-[18px] w-[18px]" />
        </button>
      </div>

      <div className="panel grid gap-4 p-4 md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] max-sm:flex max-sm:flex-col max-sm:gap-5 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="character" className="max-sm:font-display max-sm:text-base max-sm:font-bold">Character</Label>
            <Link href="/characters" className="text-xs text-neutral-400 hover:text-neutral-100 sm:hidden">See all</Link>
          </div>
          <CharacterPicker
            id="character"
            value={characterId}
            onChange={setCharacterId}
            characters={characters.map((c) => ({ id: c.id, name: c.name, photo: c.photo, note: c.ready ? undefined : "No images yet" }))}
          />
          <GroupAdd
            primaryId={characterId}
            value={groupIds}
            onChange={setGroupIds}
            characters={characters.map((c) => ({ id: c.id, name: c.name, photo: c.photo, sheet: hasSheet(c) }))}
            disabled={writeOnly}
            disabledNote={generation ? "Group photos are made here: set Make the image to Here to add characters." : undefined}
          />
          {groupOn && !hasSheet(character) && <p className="text-sm text-amber-400">{character.name} needs a reference sheet for a group photo.</p>}
          {!character.ready ? (
            <p className="text-sm text-amber-400">
              Add a face sheet, body sheet or reference photo on <Link href={`/characters/${character.id}`} className="underline">the character page</Link> first.
            </p>
          ) : (
            !character.hasProfile && (
              <p className="text-sm text-amber-400">
                {character.name} has no profile yet, so the prompts can't describe her exactly. <Link href={`/characters/${character.id}`} className="underline">Build her profile</Link> first for the best results.
              </p>
            )
          )}
        </section>

        <section
          ref={targetBox}
          className="dropzone group flex cursor-pointer flex-col gap-2 p-4 max-sm:order-first max-sm:rounded-3xl max-sm:border-solid max-sm:border-neutral-800 max-sm:bg-[radial-gradient(120%_140%_at_100%_0%,rgb(232_38_94/0.28),transparent_55%),radial-gradient(90%_120%_at_0%_100%,rgb(91_91_246/0.18),transparent_60%),var(--color-neutral-900)]"
          tabIndex={0}
          aria-label="Target images"
          // Clicking anywhere on the box adds photos (the thumbnails' own buttons excepted).
          onClick={(e) => {
            if (!running && !(e.target as HTMLElement).closest("button")) input.current?.click();
          }}
          onPaste={(e) => addFiles(clipboardImages(e.clipboardData))}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
        >
          {/* Phones, before any photo: a banner with her picture and one big Paste button. */}
          {!targets.length && (
            <div className="relative -m-4 flex min-h-[10rem] overflow-hidden rounded-3xl p-4 sm:hidden">
              <div className="relative z-10 flex max-w-[64%] flex-col items-start gap-2">
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-neutral-100 ring-1 ring-white/15">Step 1</span>
                <h2 className="font-display text-[1.6rem] font-extrabold leading-[1.05] text-neutral-50">Add a photo you like</h2>
                <p className="text-xs leading-snug text-neutral-300">{character.name} goes into it, in the same pose, outfit and scene.</p>
                <div className="mt-1 flex gap-2">
                  <button type="button" disabled={running} onClick={() => void pasteFromClipboard()} className="glow-brand flex h-10 items-center gap-1.5 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white transition-transform active:scale-95">
                    <PasteIcon className="h-[18px] w-[18px]" /> Paste
                  </button>
                  <button type="button" disabled={running} onClick={() => input.current?.click()} className="flex h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-sm font-semibold text-neutral-100 ring-1 ring-white/15 transition-transform active:scale-95">
                    <UploadIcon className="h-[18px] w-[18px]" /> Upload
                  </button>
                </div>
              </div>
              {character.photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={character.photo} alt="" className="pointer-events-none absolute bottom-0 right-0 h-full w-[45%] object-cover object-top [mask-image:linear-gradient(to_left,black_55%,transparent)]" />
              )}
            </div>
          )}
          {/* Phones, with photos: the count, and paste or upload more. */}
          {targets.length > 0 && (
            <div className="flex items-center justify-between gap-2 sm:hidden">
              <h2 className="font-display text-base font-bold">Target photos <span className="text-xs font-normal text-neutral-400">{targets.length} of {MAX_TARGETS}</span></h2>
              <div className="flex gap-1.5">
                <button type="button" aria-label="Clear targets" title="Clear targets" disabled={running} onClick={clearTargets} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-neutral-100 ring-1 ring-white/15 active:scale-95 disabled:opacity-50"><TrashIcon className="h-[18px] w-[18px]" /></button>
                <button type="button" aria-label="Paste another photo" disabled={running || targets.length >= MAX_TARGETS} onClick={() => void pasteFromClipboard()} className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-white active:scale-95 disabled:opacity-50"><PasteIcon className="h-[18px] w-[18px]" /></button>
                <button type="button" aria-label="Upload another photo" disabled={running || targets.length >= MAX_TARGETS} onClick={() => input.current?.click()} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-neutral-100 ring-1 ring-white/15 active:scale-95 disabled:opacity-50"><UploadIcon className="h-[18px] w-[18px]" /></button>
              </div>
            </div>
          )}
          {pasteError && <p role="alert" className="text-xs text-amber-300">{pasteError}</p>}
          <div className="flex items-center justify-between gap-2 max-sm:hidden">
            <h2 className="font-semibold">1. Target images <span className="text-xs font-normal text-neutral-500">up to {MAX_TARGETS}</span></h2>
            <div className="flex gap-1.5">
              {targets.length > 0 && (
                <Button type="button" size="sm" variant="secondary" disabled={running} onClick={clearTargets} className="gap-1.5">
                  <TrashIcon className="h-4 w-4" /> Clear targets
                </Button>
              )}
              <button type="button" aria-label="Paste from the clipboard" title="Paste from the clipboard" disabled={running} onClick={() => void pasteFromClipboard()} className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-700 bg-neutral-800/70 text-neutral-200 transition-all hover:border-brand-500/60 hover:text-white active:scale-95 disabled:opacity-50"><PasteIcon className="h-[18px] w-[18px]" /></button>
              <Button type="button" size="sm" variant="secondary" disabled={running} onClick={() => input.current?.click()}>Add images</Button>
            </div>
          </div>
          <p className="-mt-1 text-xs text-neutral-500 max-sm:hidden">Drag & drop, click, or paste with Ctrl+V. JPEG, PNG or WebP.</p>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onClick={(e) => e.stopPropagation()} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <div className={`flex flex-wrap gap-2.5 ${targets.length ? "" : "max-sm:hidden"}`}>
            {targets.map((t) => (
              <div key={t.id} className="relative">
                {/* Click to see the target full size; the arrows step through every target. */}
                <button
                  type="button"
                  aria-label="View this target image full size"
                  onClick={() => viewTarget(t.preview)}
                  className="block cursor-zoom-in rounded-[inherit] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={t.preview} alt="" className="thumb h-20 w-20 animate-pop-in object-cover ring-1 ring-white/10 transition-opacity hover:opacity-85" />
                </button>
                {o.clean && t.clean && t.clean.removed.length > 0 && (
                  <span className="absolute bottom-1 left-1 rounded bg-emerald-950/90 px-1.5 py-0.5 text-[10px] text-emerald-300" title={`Removed: ${t.clean.removed.join(", ")}`}>
                    Cleaned
                  </span>
                )}
                {!running && (
                  <RemoveButton label="Remove image" onClick={() => setTargets((x) => x.filter((y) => y.id !== t.id))} small />
                )}
              </div>
            ))}
            {targets.length < MAX_TARGETS && (
              <span
                aria-hidden="true"
                className="flex h-20 w-20 items-center justify-center rounded-xl border border-dashed border-neutral-700 text-2xl font-light text-neutral-500 transition-colors group-hover:border-brand-500/60 hover:border-brand-500/60 hover:text-brand-400"
              >
                +
              </span>
            )}
          </div>
        </section>
      </div>

      <MobileSheet open={sheet} onClose={() => setSheet(false)} title="Options" className="panel flex flex-col gap-4 p-4">
        <h2 className="font-semibold max-sm:hidden">2. Options</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1.5 text-sm">
            Pose
            <select className={select} value={o.poseMode} onChange={(e) => set("poseMode", e.target.value as Options["poseMode"])}>
              <option value="keep">Keep the target's pose</option>
              <option value="natural">Natural pose</option>
              <option value="social">Random social pose</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Outfit
            <select className={select} value={outfitChoice(o)} onChange={(e) => setO((x) => ({ ...x, ...OUTFIT_CHOICES[e.target.value as OutfitChoice].set }))}>
              {(Object.keys(OUTFIT_CHOICES) as OutfitChoice[]).map((k) => <option key={k} value={k}>{OUTFIT_CHOICES[k].label}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Versions per target
            <select className={select} value={o.count} onChange={(e) => set("count", Number(e.target.value))}>
              {Array.from({ length: MAX_VERSIONS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Which person
            <Input value={o.who} maxLength={200} onChange={(e) => set("who", e.target.value)} placeholder='e.g. "the woman on the left"' />
          </label>
        </div>

        {outfitChoice(o) === "extracted" && (
          <div className="flex flex-col gap-2">
            <ImageDrop
              title="Outfit photo"
              hint={extracting ? "Reading the outfit…" : "A photo of the outfit to put her in. Click, drop or paste."}
              preview={outfitPhoto}
              disabled={extracting || running}
              onPick={(file) => void readOutfit(file)}
              onClear={() => {
                setOutfitPhoto(undefined);
                setO((x) => ({ ...x, exText: "" }));
              }}
            />
            {describeOutfit || o.exText ? (
              <>
                <Label htmlFor="outfit">{outfitPhoto ? "What the AI saw (edit anything)" : "The outfit in words"}</Label>
                <Textarea
                  id="outfit"
                  value={o.exText}
                  maxLength={2000}
                  onChange={(e) => {
                    setDescribeOutfit(true);
                    set("exText", e.target.value);
                  }}
                  placeholder="e.g. a black satin slip dress, gold hoop earrings and white trainers"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Input value={outfitName} maxLength={60} onChange={(e) => setOutfitName(e.target.value)} placeholder="Name, e.g. Black gym set" aria-label="Outfit name" className="max-w-64" />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!outfitName.trim() || !o.exText.trim()}
                    onClick={async () => {
                      const r = await saveOutfit({ name: outfitName, text: o.exText });
                      if (!r.ok) return show(tokenGate(r.error));
                      setOutfits((list) => [r.outfit, ...list]);
                      setOutfitName("");
                      show("Outfit saved.");
                    }}
                  >
                    Save outfit
                  </Button>
                </div>
              </>
            ) : (
              <button type="button" onClick={() => setDescribeOutfit(true)} className="self-start text-sm text-neutral-400 underline-offset-2 hover:text-neutral-200 hover:underline">
                Or describe it in words
              </button>
            )}
            {outfits.length > 0 && (
              <div className="flex flex-wrap gap-1.5" aria-label="Saved outfits">
                {outfits.map((x) => (
                  <span key={x.id} className={`flex items-center gap-1 rounded-full border pl-2.5 pr-1 text-xs transition-colors ${o.exText === x.text ? "border-brand-500/70 bg-brand-500/15" : "border-neutral-700 hover:border-neutral-500"}`}>
                    <button type="button" className="py-1" title={x.text} onClick={() => {
                      setOutfitPhoto(undefined);
                      setO((v) => ({ ...v, exText: x.text, ...OUTFIT_CHOICES.extracted.set }));
                    }}>{x.name}</button>
                    <button
                      type="button"
                      aria-label={`Delete outfit ${x.name}`}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-700"
                      onClick={() => {
                        if (!window.confirm(`Delete the outfit "${x.name}"?`)) return;
                        setOutfits((list) => list.filter((y) => y.id !== x.id));
                        void deleteOutfit(x.id);
                      }}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-700 px-3 py-1.5 transition-colors hover:border-neutral-500 has-[:checked]:border-brand-500/70 has-[:checked]:bg-brand-500/15">
            <input type="checkbox" checked={o.hair} onChange={(e) => set("hair", e.target.checked)} /> Hairstyle variant
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-700 px-3 py-1.5 transition-colors hover:border-neutral-500 has-[:checked]:border-brand-500/70 has-[:checked]:bg-brand-500/15">
            <input type="checkbox" checked={o.clean} onChange={(e) => set("clean", e.target.checked)} /> Clean up overlays
            <InfoTip label="About cleaning up overlays">Removes app buttons, watermarks, usernames, stickers and captions laid on top of a screenshot before the prompt is written: cropped off when they sit clear of the person, painted over otherwise. Your original is kept.</InfoTip>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-700 px-3 py-1.5 transition-colors hover:border-neutral-500 has-[:checked]:border-brand-500/70 has-[:checked]:bg-brand-500/15">
            <input type="checkbox" checked={xref} onChange={(e) => setXref(e.target.checked)} /> X references
            {billing === "credits" && <span className="text-xs text-neutral-500">+{XREF_CREDITS} tokens a photo</span>}
            <InfoTip label="About X references">Also sends her X Reference photos (from her page) to the image model when you generate, after her other references. Each photo adds {XREF_CREDITS} tokens to every image (when it is paid with tokens).</InfoTip>
          </label>
        </div>

        <label className="flex flex-col gap-1.5 text-sm">
          Extra direction
          <Textarea value={o.extra} maxLength={2000} onChange={(e) => set("extra", e.target.value)} placeholder="Optional. Anything else for every prompt, e.g. golden hour light" />
        </label>

        <details className="text-sm">
          <summary className="cursor-pointer text-neutral-400">More options</summary>
          <div className="mt-3 flex flex-col gap-3">
            {/* How the prompt is written: rarely changed, so kept out of the main choices. */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="flex items-center gap-1.5">Prompt for <InfoTip label="About Prompt for">With character sheet: the prompt opens with your reference tag, for generators that get her sheet. Text only: her identity is written out in full.</InfoTip></span>
              <select className={select} value={o.mode} onChange={(e) => set("mode", e.target.value as Options["mode"])}>
                <option value="ref">With character sheet</option>
                <option value="text">Text only</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              Style
              <select className={select} value={o.len} onChange={(e) => set("len", e.target.value as Options["len"])}>
                <option value="full">Sectioned</option>
                <option value="narrative">Narrative</option>
                <option value="short">Short</option>
              </select>
            </label>
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={o.withRefs} onChange={(e) => set("withRefs", e.target.checked)} /> Also send her reference photos to the prompt writer
              <InfoTip label="About sending reference photos">The writer always gets her profile and her sheet's words. Sending her photos too can help with marks and details, and costs more.</InfoTip>
            </label>
            {writeOnly && <label className="flex flex-col gap-1.5">
              <span className="flex items-center gap-1.5">Reference tag <InfoTip label="About the reference tag">What the prompt calls her sheet in your own generator, with "With character sheet". Generate here handles it for you.</InfoTip></span>
              <Input value={o.tag} maxLength={40} onChange={(e) => set("tag", e.target.value)} className="max-w-40" />
            </label>}
          </div>
        </details>
        {phone && <div className="border-t border-neutral-800 pt-4">{controls}</div>}
      </MobileSheet>

      <div className="panel flex flex-wrap items-start justify-between gap-4 p-4 max-sm:flex-nowrap max-sm:rounded-3xl max-sm:p-2">
        {!phone && controls}

        <div className="flex flex-wrap items-center gap-3 sm:mt-[1.375rem] max-sm:w-full max-sm:flex-nowrap max-sm:gap-2">
          <button type="button" onClick={() => setSheet(true)} className="flex h-12 shrink-0 items-center gap-2 rounded-2xl border border-neutral-700 bg-neutral-800/60 px-4 text-sm font-semibold text-neutral-100 transition-transform active:scale-95 sm:hidden">
            <SlidersIcon className="h-[18px] w-[18px]" /> Options
          </button>
          <Button type="button" size="lg" onClick={() => void run()} disabled={running || !targets.length || !character.ready} className="max-sm:h-12 max-sm:flex-1 max-sm:rounded-2xl">
            {running ? "Writing..." : "Write prompts"}
          </Button>
          {running && (
            <Button type="button" variant="secondary" onClick={() => { stop.current = true; rerunAfter.current = false; abort.current?.abort(); }}>Stop</Button>
          )}
          {summary && <p role="status" className={`text-sm max-sm:hidden ${summary.good ? "text-neutral-300" : "text-red-400"}`}>{summary.text}</p>}
        </div>
      </div>
      {summary && <p role="status" className={`-mt-2 px-1 text-sm sm:hidden ${summary.good ? "text-neutral-300" : "text-red-400"}`}>{summary.text}</p>}

      {results.length > 0 && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">Prompts</h2>
            {!writeOnly && !running && (() => {
              const n = results.reduce((sum, t) => sum + (t.versions?.filter(Boolean).length ?? 0), 0);
              return n > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <BatchSizeToggle />
                  <BatchStartButton size="sm" n={n} question={() => batchConfirmText(n, n > 1 ? "images" : "image", billing)} onStart={() => setRunAll((v) => v + 1)}>
                    Generate all
                    <BatchCost n={n} />
                  </BatchStartButton>
                </div>
              ) : null;
            })()}
          </div>
          {writeOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-neutral-500">
                Finished prompts to paste into another generator: her look, the realism and the rules are written in. Attach the images shown on each one, in that order.
              </p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const all = results.flatMap((t, ti) =>
                    (t.versions ?? []).flatMap((v, k) => {
                      const p = standalone[t.id]?.key === standaloneKey(t) ? standalone[t.id]?.prompts?.[k] : undefined;
                      if (!v || !p) return [];
                      const name = `Target ${ti + 1}${(t.versions?.length ?? 0) > 1 ? ` · version ${k + 1}` : ""}`;
                      return [`${name}\nAttach: ${p.attach.join(", ")}\n${p.copy}`];
                    }),
                  );
                  if (!all.length) return show("Still finishing the prompts.");
                  void navigator.clipboard.writeText(all.join("\n\n"));
                  show("Copied.");
                }}
              >
                Copy all
              </Button>
            </div>
          )}
          {(() => {
            // Position of each prompt across all targets, so "Generate all" starts them one after another.
            let position = 0;
            return results.map((t, ti) =>
            (t.versions?.length ? t.versions : [null]).map((v, k) => {
              const startAt = v ? position++ : 0;
              const label = (results.length > 1 ? `Target ${ti + 1} of ${results.length}` : "Target") + (o.count > 1 && t.versions ? ` · version ${k + 1}` : "");
              const sa = writeOnly && v ? standalone[t.id] : undefined;
              const ready = sa?.key === standaloneKey(t) ? sa.prompts?.[k] : undefined;
              const cardKey = `${t.id}-${k}`;
              const own = v ? promptEdits[cardKey] : undefined;
              const edited = !!v && !!own && own.base === v.text && own.text.trim() !== v.text.trim() && own.text.trim().length > 0;
              const text = v ? (own && own.base === v.text ? own.text : v.text) : "";
              const tagCount = sentRefs(characters.find((c) => c.id === (t.characterId ?? characterId)), 1).length + (editTarget ? 1 : 0) || 3;
              return (
                <article key={`${t.id}-${k}`} className="panel flex animate-fade-up flex-col gap-3 p-5 max-sm:rounded-3xl max-sm:p-4">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      aria-label={`View target ${ti + 1} full size`}
                      onClick={() => viewTarget(t.preview)}
                      className="shrink-0 cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.preview} alt={`Target ${ti + 1}`} className="h-14 w-14 rounded-lg object-cover ring-1 ring-white/10 transition-opacity hover:opacity-85" />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <b className="text-sm">{label}</b>
                      <span role="status" className={`text-xs ${t.state === "error" ? "text-red-400" : "text-neutral-400"}`}>
                        {v ? t.status : t.state === "done" ? "This version was not written." : t.status}
                      </span>
                      {o.clean && t.clean && t.clean.removed.length > 0 && <span className="text-xs text-emerald-300">Cleaned. Removed: {t.clean.removed.join(", ")}</span>}
                      {/* A prompt that wasn't written: write this target again, leaving the others alone. */}
                      {!v && !running && (t.state === "done" || t.state === "error") && (
                        <button
                          type="button"
                          onClick={() => void run(t.id)}
                          disabled={!character.ready}
                          className="mt-1 inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-brand-400 transition-colors hover:text-brand-300 disabled:opacity-50"
                        >
                          <RetryIcon className="h-[13px] w-[13px]" /> Retry target
                        </button>
                      )}
                      {t.state === "busy" && t.live && <LiveText text={liveText(t.live)} />}
                    </div>
                    {v && (
                      <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                        {/* Writes this target's prompt again; the other targets stay as they are. */}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={running || !character.ready}
                          onClick={() => {
                            if (edited && !window.confirm("Rewrite this prompt? Your changes to it are replaced.")) return;
                            void run(t.id, true);
                          }}
                          className="gap-1.5"
                        >
                          <RetryIcon className="h-4 w-4" /> Rewrite
                        </Button>
                        {!writeOnly && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              void navigator.clipboard.writeText(edited ? text : v.text);
                              show("Copied.");
                            }}
                          >
                            Copy
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {v && writeOnly && v.meta.group && (
                    <>
                      <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm">{v.text}</pre>
                      <p className="text-xs text-neutral-500">Group photos are made here, with every woman&apos;s reference sheets. Set Make the image to Here to generate it.</p>
                    </>
                  )}
                  {v && writeOnly && !v.meta.group && (
                    <>
                      {ready ? (
                        <>
                          <AttachStrip items={ready.attachItems} photo={t.preview} />
                          <CopyOpen text={ready.copy} />
                          <div className="max-h-96 overflow-auto text-sm">
                            <TaggedPrompt text={ready.copy} />
                          </div>
                        </>
                      ) : sa?.error && sa.key === standaloneKey(t) ? (
                        <p role="alert" className="text-sm text-red-400">{sa.error}</p>
                      ) : (
                        <p className="text-sm text-neutral-400">Finishing the prompt...</p>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {v.tags.map((x) => <span key={x} className="rounded-full bg-neutral-800 px-2 py-0.5 text-xs text-neutral-300">{x}</span>)}
                      </div>
                    </>
                  )}
                  {v && !writeOnly && (
                    <>
                      <TagTextarea
                        value={text}
                        onChange={(next) => setPromptEdits((x) => ({ ...x, [cardKey]: { base: v.text, text: next } }))}
                        tags={tagCount}
                        rows={12}
                        maxLength={5000}
                      />
                      <div className="-mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                        <span>{edited ? "Edited. Generate uses your version." : "Type in the box to change the prompt before you generate."}</span>
                        {edited && (
                          <button
                            type="button"
                            className="font-medium text-neutral-300 underline-offset-4 hover:text-white hover:underline"
                            onClick={() => setPromptEdits((x) => {
                              const { [cardKey]: _drop, ...rest } = x;
                              return rest;
                            })}
                          >
                            Undo my edits
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {v.tags.map((x) => <span key={x} className="rounded-full bg-neutral-800 px-2 py-0.5 text-xs text-neutral-300">{x}</span>)}
                      </div>
                      {/* The written prompt is the scene; Generate wraps it with her identity and body lock and sends these. */}
                      <p className="text-xs text-neutral-500">
                        {v.meta.group ? (
                          "Group photo: sent with each woman's reference sheets, in order, each keeping her own face and body."
                        ) : (
                          <>
                            Sent with {sentRefs(characters.find((c) => c.id === (t.characterId ?? characterId)), 1).join(", ") || "her references"}
                            {editTarget ? ", then your target photo as the last image." : ", under her identity and body lock."}
                          </>
                        )}
                      </p>
                      <div data-generate-anchor className="scroll-mt-24" aria-hidden="true" />
                      <GenerateImage xrefs={false}
                        prompt={edited ? text : v.text}
                        characterId={v.meta.group ? undefined : (t.characterId ?? characterId)}
                        extraPaths={[]}
                        kind={v.meta.group ? "group_photo" : "inject"}
                        meta={v.meta.group ? { group: v.meta.group, real: true } : { ...metaForRun(v.meta, t.writtenPath ?? t.path ?? null, editTarget), ...(xref ? { xref: true } : {}), ...(edited ? { edited: true } : {}) }}
                        autoAspectRatio={t.ratio}
                        matchTarget={!!editTarget && !v.meta.group}
                        historyId={v.historyId}
                        runSignal={runAll}
                        runDelayMs={staggerDelay(startAt)}
                      />
                    </>
                  )}
                </article>
              );
            }),
            );
          })()}
        </section>
      )}
      {toast}
    </div>
  );
}

/** The prompt as the model writes it, kept scrolled to the newest words, with a blinking cursor. */
function LiveText({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text]);
  return (
    <div
      ref={box}
      aria-live="off"
      className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 font-mono text-xs leading-relaxed text-neutral-300"
    >
      {text}
      <span aria-hidden="true" className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-brand-400 align-middle" />
    </div>
  );
}
