"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useGeneration } from "@/components/app-context";
import { AttachStrip, TaggedPrompt, type AttachTile } from "@/components/attach-strip";
import { CharacterPicker } from "@/components/character-picker";
import { CopyOpen } from "@/components/copy-open";
import { GenerateImage } from "@/components/generate-image";
import { ImageDrop } from "@/components/image-drop";
import { uploadImage } from "@/components/image-slot";
import { removeCharacterImage } from "@/app/(app)/characters/media-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { segItem, segTrack } from "@/components/ui/segmented";
import { createPersona, saveReferenceSheet } from "@/app/(app)/reference-sheet/actions";
import { sheetPrompts } from "@/lib/ai/prompts/sheets";
import type { SheetSlot } from "@/lib/reference-sheet";
import { Textarea } from "@/components/ui/textarea";
import { SHEET_DIRECTION_MAX, MAX_BODY_PHOTOS, SHEET_ASPECT_RATIO } from "@/lib/sheet-options";
import { BodyTunePanel } from "@/components/body-tune";
import { tuneSentences, type BodyTune } from "@/lib/body-tune";
import type { UploadSlot } from "@/lib/images";
import { cn } from "@/lib/utils";
import { tokenGate } from "@/components/out-of-tokens";

export interface SheetImage {
  path: string;
  url: string;
}
export interface SheetCharacter {
  id: string;
  name: string;
  faceSheet: SheetImage | null;
  bodySheet: SheetImage | null;
  /** Her picture in the character picker (her face sheet is used without one). */
  photo?: string | null;
}

type Photo = { preview: string; path?: string; error?: string; busy?: boolean };

/** One uploaded photo: shown straight away, then holds the stored path once the upload is done. */
function usePhoto(slot: UploadSlot = "target") {
  const [photo, setPhoto] = useState<Photo | null>(null);
  // Counts picks and clears, so an upload that finishes after its box was emptied doesn't fill it again.
  const run = useRef(0);
  const clear = useCallback(() => {
    run.current++;
    setPhoto(null);
  }, []);
  const pick = useCallback(
    async (file: File, characterId?: string) => {
      const id = ++run.current;
      const preview = URL.createObjectURL(file);
      setPhoto({ preview, busy: true });
      try {
        const path = await uploadImage(file, slot, characterId);
        if (id === run.current) setPhoto({ preview, path });
      } catch (e) {
        if (id === run.current) setPhoto({ preview, error: e instanceof Error ? e.message : "Upload failed" });
      }
    },
    [slot],
  );
  return [photo, pick, clear] as const;
}

function PhotoDrop({ title, hint, photo, onPick, onClear, layout, crop }: { title: string; hint: string; photo: Photo | null; onPick: (f: File) => void; onClear?: () => void; layout?: "row" | "tile"; crop?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <ImageDrop title={title} hint={hint} preview={photo?.preview} disabled={photo?.busy} onPick={onPick} onClear={onClear} layout={layout} crop={crop} />
      {photo?.busy && <p className="text-xs text-neutral-500">Uploading...</p>}
      {photo?.error && <p role="alert" className="text-sm text-red-400">{photo.error}</p>}
    </div>
  );
}

const STEPS = [
  { id: 1, label: "Face photo", short: "Face" },
  { id: 2, label: "Face sheet", short: "Sheet" },
  { id: 3, label: "Body photos", short: "Body" },
  { id: 4, label: "Reference sheet", short: "Result" },
] as const;

/** Where to make a face photo when she doesn't have one yet (opens in a new tab). */
const FACE_MAKERS = [
  { name: "Midjourney", href: "https://www.midjourney.com/" },
  { name: "This Person Not Exist", href: "https://thispersonnotexist.org/" },
  { name: "Gemini", href: "https://gemini.google.com/" },
  { name: "ChatGPT", href: "https://chatgpt.com/" },
];

/**
 * The progress line across the top: numbered steps, done ones ticked and tappable to go back. Once a face photo is
 * added, the Face photo step shows it in place of its circle, so her face stays in view through every step.
 */
function SheetDirection({ kind, value, onChange }: { kind: "face" | "body"; value: string; onChange: (value: string) => void }) {
  const id = `sheet-direction-${kind}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>Extra direction <span className="font-normal text-neutral-400">(optional)</span></Label>
        <span className="text-xs tabular-nums text-neutral-400">{value.length}/{SHEET_DIRECTION_MAX}</span>
      </div>
      <Textarea
        id={id}
        rows={3}
        maxLength={SHEET_DIRECTION_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={kind === "face" ? "Keep her freckles visible and tuck her hair behind her ears." : "Keep her shoulders relaxed and her hair behind her back in every view."}
      />
    </div>
  );
}

function Stepper({ step, reached, onGo, face }: { step: number; reached: number; onGo: (n: number) => void; face?: string }) {
  return (
    <ol aria-label="Steps" className="flex items-start">
      {STEPS.map((s, i) => {
        const done = s.id < step;
        const on = s.id === step;
        const can = s.id <= reached && !on;
        const thumb = s.id === 1 ? face : undefined;
        return (
          <li key={s.id} className="flex min-w-0 flex-1 items-start">
            <button
              type="button"
              disabled={!can}
              onClick={() => onGo(s.id)}
              aria-current={on ? "step" : undefined}
              className="group flex min-w-0 flex-1 flex-col items-center gap-1.5 disabled:cursor-default"
            >
              {/* Every step sits in a row as tall as the face thumbnail (once there is one), so circles, lines and labels line up. */}
              <span className={cn("flex items-center justify-center", face ? "h-12 sm:h-14" : "h-9")}>
                {thumb ? (
                  <span
                    className={cn(
                      "relative h-12 w-12 shrink-0 rounded-full border-2 transition-all duration-300 sm:h-14 sm:w-14",
                      on ? "glow-brand scale-110 border-brand-500" : "border-emerald-400/70",
                      can && "group-hover:border-neutral-300",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a local blob preview of her upload */}
                    <img src={thumb} alt="" className="h-full w-full rounded-full object-cover" />
                    {done && (
                      <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-neutral-950 bg-emerald-500 text-white">
                        <svg viewBox="0 0 20 20" className="h-3 w-3 fill-none stroke-current" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                        </svg>
                      </span>
                    )}
                  </span>
                ) : (
                <span
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold transition-all duration-300",
                    on && "glow-brand scale-110 border-brand-500 bg-brand-500 text-white",
                    done && "border-emerald-400/60 bg-emerald-500/20 text-emerald-300",
                    !on && !done && "border-neutral-700 bg-neutral-900 text-neutral-500",
                    can && "group-hover:border-neutral-500",
                  )}
                >
                  {done ? (
                    <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                    </svg>
                  ) : (
                    s.id
                  )}
                </span>
                )}
              </span>
              <span className={cn("max-w-full truncate px-1 text-center text-[11px] font-semibold leading-tight sm:text-xs", on ? "text-neutral-50" : done ? "text-neutral-300" : "text-neutral-500")}>
                <span className="sm:hidden">{s.short}</span>
                <span className="max-sm:hidden">{s.label}</span>
              </span>
            </button>
            {i < STEPS.length - 1 && <span aria-hidden="true" className={cn(face ? "mt-[23px] sm:mt-[27px]" : "mt-[17px]", "h-0.5 w-4 shrink-0 rounded-full transition-colors duration-500 sm:w-10", s.id < step ? "bg-emerald-400/50" : "bg-neutral-800")} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Without image generation: the finished prompt, the images to attach in order, and Copy & open. */
function PromptCard({ prompt, items }: { prompt: string; items: AttachTile[] }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-neutral-800 bg-neutral-950/40 p-4 max-sm:p-3">
      <AttachStrip items={items} photo="" />
      <CopyOpen text={prompt} />
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-neutral-400 hover:text-neutral-200">Show the prompt</summary>
        <div className="mt-2 max-h-72 overflow-auto text-neutral-300"><TaggedPrompt text={prompt} /></div>
      </details>
    </div>
  );
}

// Under a finished sheet: make it the persona's face or body sheet. The old one is replaced, so ask first.
function SaveSheet({
  character,
  slot,
  generationId,
  current,
  onSaved,
}: {
  character: SheetCharacter;
  slot: SheetSlot;
  generationId: string;
  current: SheetImage | null;
  onSaved: (image: SheetImage) => void;
}) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({});
  const noun = slot === "face_sheet" ? "face sheet" : "body sheet";

  async function save() {
    if (current && !window.confirm(`This replaces ${character.name}'s current ${noun}. Continue?`)) return;
    setState({ busy: true });
    const res = await saveReferenceSheet({ generationId, characterId: character.id, slot });
    if (!res.ok) return setState({ error: tokenGate(res.error) });
    onSaved({ path: res.path, url: res.url });
    setState({ saved: true });
  }

  if (state.saved) return <p role="status" className="text-sm text-emerald-300">Saved as {character.name}&apos;s {noun}.</p>;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={save} disabled={state.busy}>
          {state.busy ? "Saving..." : `Save as ${character.name}'s ${noun}`}
        </Button>
        <p className="text-xs text-neutral-500">Generated images are deleted after 72 hours. Saving keeps this one.</p>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-400">{state.error}</p>}
    </div>
  );
}

// Hands a finished face sheet to the next step as soon as it's ready.
function UseAsFaceSheet({ generationId, url, onUse }: { generationId: string; url: string; onUse: (sheet: { id: string; url: string }) => void }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    onUse({ id: generationId, url });
  }, [generationId, url, onUse]);
  return <p className="text-xs text-neutral-500">Ready for step 3 and 4 as her face sheet.</p>;
}


function StepCard({ n, title, intro, children }: { n: number; title: string; intro: string; children: React.ReactNode }) {
  return (
    <section key={n} aria-labelledby={`wz-step-${n}`} className="panel flex animate-fade-up flex-col gap-4 p-5 max-sm:rounded-3xl max-sm:p-4">
      <div>
        <h2 id={`wz-step-${n}`} className="font-display text-xl font-bold text-neutral-50 sm:text-2xl">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-neutral-400">{intro}</p>
      </div>
      {children}
    </section>
  );
}

function Nav({ onBack, next, nextLabel, nextDisabled, note }: { onBack?: () => void; next?: () => void; nextLabel: string; nextDisabled?: boolean; note?: string }) {
  return (
    <div className="flex flex-col gap-2 border-t border-neutral-800 pt-4">
      {note && <p className="text-xs text-neutral-500">{note}</p>}
      <div className="flex items-center justify-between gap-3">
        {onBack ? (
          <Button type="button" variant="ghost" onClick={onBack}>Back</Button>
        ) : (
          <span />
        )}
        {next && (
          <Button type="button" size="lg" onClick={next} disabled={nextDisabled} className="animate-pop-in max-sm:flex-1 sm:min-w-44">{nextLabel}</Button>
        )}
      </div>
    </div>
  );
}

/**
 * Creating a persona, step by step: 1 a face photo, 2 a face sheet (made here, or add your own), 3 up to three body
 * photos, 4 the face and body reference sheet. With image generation on, each sheet is made right here and saved to her;
 * otherwise each step hands you a finished prompt (with the images to attach, in order) for your own image generator.
 */
export function ReferenceWizard({ characters, initialCharacterId, atLimit = false }: { characters: SheetCharacter[]; initialCharacterId?: string; atLimit?: boolean }) {
  const generation = useGeneration();
  const [list, setList] = useState(characters);
  // "" means a new persona (the default: this is usually the very first step of creating one).
  const [characterId, setCharacterId] = useState(() => {
    const wanted = characters.find((c) => c.id === initialCharacterId)?.id;
    return wanted ?? (atLimit ? (characters[0]?.id ?? "") : "");
  });
  const [step, setStep] = useState(1);
  const [reached, setReached] = useState(1);
  const [name, setName] = useState("");
  const [lastName, setLastName] = useState("");
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [facePhoto, pickFacePhoto, clearFacePhoto] = usePhoto();
  const [faceSheetUpload, pickFaceSheetFile, clearFaceSheetUpload] = usePhoto("face_sheet");
  const [bodySheetUpload, pickBodySheetFile, clearBodySheetUpload] = usePhoto("body_sheet");
  const [body1, pickBody1, clearBody1] = usePhoto();
  const [body2, pickBody2, clearBody2] = usePhoto();
  const [body3, pickBody3, clearBody3] = usePhoto();
  // Sheets saved or made during this visit (null: removed during this visit).
  const [saved, setSaved] = useState<Record<string, { face?: SheetImage | null; body?: SheetImage | null }>>({});
  const [madeFace, setMadeFace] = useState<{ id: string; url: string } | null>(null);
  const [faceDirection, setFaceDirection] = useState("");
  const [bodyDirection, setBodyDirection] = useState("");
  const [tune, setTune] = useState<BodyTune>({});
  const [opts, setOpts] = useState({ blend: false, noTattoos: true });

  const character = list.find((c) => c.id === characterId) ?? null;
  const isNew = !character;
  const go = (n: number) => {
    setStep(n);
    setReached((r) => Math.max(r, n));
    setError(undefined);
    requestAnimationFrame(() => document.getElementById("wz-top")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  const savedFace = character ? (saved[character.id]?.face !== undefined ? (saved[character.id].face ?? null) : character.faceSheet) : null;
  const savedBody = character ? (saved[character.id]?.body !== undefined ? (saved[character.id].body ?? null) : character.bodySheet) : null;

  // Her profile's face sheet fills the boxes on steps 1 and 2 by itself, until something new is added.
  const savedFacePhoto: Photo | null = savedFace ? { preview: savedFace.url, path: savedFace.path } : null;
  const showSavedFace = !facePhoto && !!savedFacePhoto;
  const showSavedSheet = !faceSheetUpload && !madeFace && !!savedFacePhoto;

  /** Another persona: her own saved sheets load, and nothing made or added for the last one carries over. */
  function pickCharacter(id: string) {
    setError(undefined);
    if (id === characterId) return;
    if (character) {
      // Sheets added here are already on her profile: remember them in case she's picked again.
      const added = {
        ...(faceSheetUpload?.path ? { face: { path: faceSheetUpload.path, url: faceSheetUpload.preview } } : {}),
        ...(bodySheetUpload?.path ? { body: { path: bodySheetUpload.path, url: bodySheetUpload.preview } } : {}),
      };
      setSaved((s) => ({ ...s, [character.id]: { ...s[character.id], ...added } }));
      clearFacePhoto();
    }
    clearFaceSheetUpload();
    clearBodySheetUpload();
    setMadeFace(null);
    setFaceDirection("");
    setBodyDirection("");
    setCharacterId(id);
  }

  /** The ✕ on a sheet added here: it was saved onto her straight away, so it comes off her too. */
  function removeSheet(kind: "face" | "body") {
    if (!character) return;
    const upload = kind === "face" ? faceSheetUpload : bodySheetUpload;
    (kind === "face" ? clearFaceSheetUpload : clearBodySheetUpload)();
    setSaved((s) => ({ ...s, [character.id]: { ...s[character.id], [kind]: null } }));
    if (upload?.path) void removeCharacterImage(character.id, kind === "face" ? "face_sheet" : "body_sheet", upload.path);
  }
  // The face used for the body sheet: one she added, else the one made in step 2, else her saved sheet, else the photo.
  const face: { path?: string; generation?: string; preview?: string; isSheet: boolean } | null = faceSheetUpload?.path
    ? { path: faceSheetUpload.path, preview: faceSheetUpload.preview, isSheet: true }
    : madeFace
      ? { generation: madeFace.id, preview: madeFace.url, isSheet: true }
      : savedFace
        ? { path: savedFace.path, preview: savedFace.url, isSheet: true }
        : facePhoto?.path
          ? { path: facePhoto.path, preview: facePhoto.preview, isSheet: false }
          : null;
  const bodies = [body1, body2, body3].filter((b): b is Photo & { path: string } => !!b?.path);
  const bodyPaths = bodies.map((b) => b.path);

  const faceOpts = faceDirection.trim() ? { direction: faceDirection.trim() } : {};
  const sheetOpts = {
    ...(bodyDirection.trim() ? { direction: bodyDirection.trim() } : {}),
    ...(opts.blend && bodies.length > 1 ? { blend: true } : {}),
    tattoos: !opts.noTattoos,
    ...(tuneSentences(tune, "").length ? { tune } : {}),
  };

  // Step 1 -> 2: a new persona is created now (just her name), so sheets can be made for her and saved.
  async function finishStep1() {
    setError(undefined);
    if (character) return go(2);
    setBusy(true);
    const r = await createPersona({ name, lastName, attested });
    setBusy(false);
    if (!r.ok) return setError(tokenGate(r.error));
    setList((l) => [...l, { id: r.id, name: r.name, faceSheet: null, bodySheet: null, photo: null }]);
    setCharacterId(r.id);
    // A refresh now resumes with her picked.
    window.history.replaceState(null, "", `/reference-sheet?character=${r.id}`);
    go(2);
  }

  const doneSheet = !!savedBody || !!bodySheetUpload?.path;
  const bodyAttach: AttachTile[] = [
    { tag: "@image1", label: face?.isSheet ? "her face sheet" : "her face photo", source: "ref", url: face?.preview },
    ...bodies.map((b, i) => ({ tag: `@image${i + 2}`, label: `body photo ${i + 1}`, source: "ref" as const, url: b.preview })),
  ];

  return (
    <div id="wz-top" className="mt-5 flex scroll-mt-20 flex-col gap-5 max-sm:mt-3 max-sm:gap-4">
      <div className="panel p-4 pb-3 max-sm:rounded-3xl max-sm:p-3">
        <Stepper step={step} reached={character && (savedFace || faceSheetUpload?.path || madeFace) ? STEPS.length : reached} onGo={go} face={facePhoto?.error ? undefined : facePhoto?.preview} />
      </div>

      {step === 1 && (
        <StepCard n={1} title="Start with her face" intro="Pick who you're making and add one clear, front-facing photo of her face. Everything else is built from it.">
          <div className="flex flex-col gap-2">
            <Label htmlFor="wz-character">Persona</Label>
            <div className="sm:max-w-sm">
              <CharacterPicker
                id="wz-character"
                value={characterId}
                onChange={pickCharacter}
                none={atLimit ? undefined : { label: "New persona", note: "Start from scratch", symbol: "+" }}
                characters={list.map((c) => ({ id: c.id, name: c.name, photo: c.photo ?? c.faceSheet?.url ?? null }))}
              />
            </div>
            {atLimit && !list.length && <p className="text-sm text-amber-400">The free plan includes 1 character, and you&apos;re at it.</p>}
          </div>

          {isNew && (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 sm:max-w-2xl sm:grid-cols-2 sm:gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wz-name">First name</Label>
                  <Input id="wz-name" value={name} maxLength={80} placeholder="e.g. Holly" onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="wz-last-name">
                    Last name <span className="font-normal text-neutral-500">(optional)</span>
                  </Label>
                  <Input id="wz-last-name" value={lastName} maxLength={60} placeholder="e.g. Rivers" autoComplete="off" onChange={(e) => setLastName(e.target.value)} />
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm text-neutral-300">
                <input type="checkbox" className="mt-1" checked={attested} onChange={(e) => setAttested(e.target.checked)} />
                I own or license any photos I use for her, or she&apos;s an invented character.
              </label>
            </div>
          )}

          <PhotoDrop
            title={showSavedFace ? "Face sheet" : "Face photo"}
            hint={
              isNew
                ? "A clear, front-facing photo. Drag & drop, click, or paste."
                : showSavedFace
                  ? "From her profile. Add a face photo to make a new one."
                  : savedFace
                    ? "Make a new face sheet from this photo in the next step."
                    : `${character?.name} has no face sheet yet. Add a clear, front-facing photo to make one.`
            }
            photo={facePhoto ?? savedFacePhoto}
            crop="Crop face photo"
            onPick={(f) => void pickFacePhoto(f)}
            onClear={showSavedFace ? undefined : clearFacePhoto}
          />

          {!facePhoto && !savedFace && (
            <p className="-mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-xs text-neutral-500">
              <span>No face yet? Make one with</span>
              {FACE_MAKERS.map((m) => (
                <a key={m.name} href={m.href} target="_blank" rel="noopener noreferrer" className="rounded-full border border-neutral-700 px-2.5 py-1 font-medium text-neutral-300 transition-colors hover:border-neutral-500 hover:text-neutral-50">
                  {m.name}
                </a>
              ))}
            </p>
          )}

          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <Nav
            next={() => void finishStep1()}
            nextLabel={busy ? "Starting..." : isNew ? "Start her & continue" : "Continue"}
            nextDisabled={busy || facePhoto?.busy || (isNew ? !name.trim() || !attested || !facePhoto?.path : !facePhoto?.path && !savedFace)}
            note={isNew && (!name.trim() || !attested || !facePhoto?.path) ? "Add her first name, tick the box and add a face photo to continue." : undefined}
          />
        </StepCard>
      )}

      {step === 2 && character && (
        <StepCard
          n={2}
          title="Make her face sheet"
          intro="One face photo becomes a clean sheet of the same face: straight and smiling, facing forward, at 45 degrees and in profile. It's the strict identity reference for everything that follows."
        >
          <SheetDirection kind="face" value={faceDirection} onChange={setFaceDirection} />
          {generation ? (
            facePhoto?.path ? (
              <GenerateImage
                key={`face-${character.id}`}
                prompt="Face sheet"
                characterId={character.id}
                extraPaths={[facePhoto.path]}
                kind="reference_sheet"
                meta={{ sheet: { kind: "face", ...faceOpts } }}
                aspectRatio={SHEET_ASPECT_RATIO.face}
                defaultResolution="2k"
                actionLabel="Make face sheet"
                renderActions={(r) => (
                  <>
                    <SaveSheet character={character} slot="face_sheet" generationId={r.generationId} current={savedFace} onSaved={(img) => setSaved((s) => ({ ...s, [character.id]: { ...s[character.id], face: img } }))} />
                    <UseAsFaceSheet generationId={r.generationId} url={r.url} onUse={setMadeFace} />
                  </>
                )}
              />
            ) : face?.isSheet ? (
              <p className="text-sm text-neutral-400">Her face sheet is ready, so you can continue. To make a new one, add a face photo in step 1.</p>
            ) : (
              <p className="text-sm text-amber-300">Add a face photo in step 1 to make a sheet from it, or add a finished sheet below.</p>
            )
          ) : (
            <PromptCard
              prompt={sheetPrompts(false, false, faceOpts).face}
              items={[{ tag: "@image1", label: "her face photo", source: "ref", url: facePhoto?.preview }]}
            />
          )}

          <div className="rounded-2xl border border-dashed border-neutral-700 p-3">
            <PhotoDrop
              title={showSavedSheet ? "Her face sheet" : generation ? "Or add a face sheet you already have" : "Got your finished face sheet? Add it here"}
              hint={showSavedSheet ? "From her profile, and used for her body sheet. Adding another replaces it." : "It's saved as her face sheet, and used for her body sheet."}
              photo={faceSheetUpload ?? (showSavedSheet ? savedFacePhoto : null)}
              onPick={(f) => void pickFaceSheetFile(f, character.id)}
              onClear={showSavedSheet ? undefined : () => removeSheet("face")}
            />
          </div>

          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <Nav
            onBack={() => go(1)}
            next={() => go(3)}
            nextLabel={face?.isSheet ? "Continue" : "Skip face sheet"}
            nextDisabled={!face || faceSheetUpload?.busy}
            note={face?.isSheet ? undefined : "No face sheet yet: you can continue with your face photo, but a sheet keeps her face most consistent."}
          />
        </StepCard>
      )}

      {step === 3 && character && (
        <StepCard n={3} title="Add her body" intro={`Add one, two or three full-body photos of the body you want ${character.name} to have: the same body from other angles, or different bodies to blend into one.`}>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 [&>*]:min-w-0">
            <PhotoDrop layout="tile" title="Body photo 1" crop="Crop body photo" hint="Full body, any angle." photo={body1} onPick={(f) => void pickBody1(f)} onClear={() => clearBody1()} />
            <PhotoDrop layout="tile" title="Body photo 2" crop="Crop body photo" hint="Optional." photo={body2} onPick={(f) => void pickBody2(f)} onClear={() => clearBody2()} />
            <PhotoDrop layout="tile" title="Body photo 3" crop="Crop body photo" hint="Optional." photo={body3} onPick={(f) => void pickBody3(f)} onClear={() => clearBody3()} />
          </div>
          <p className="-mt-1 text-xs text-neutral-500">Up to {MAX_BODY_PHOTOS} photos. Her face comes from {face?.isSheet ? "her face sheet" : "her face photo"}.</p>
          {bodies.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">These photos show</span>
              <div role="radiogroup" aria-label="These photos show" className={segTrack}>
                {([false, true] as const).map((b) => (
                  <button key={String(b)} type="button" role="radio" aria-checked={opts.blend === b} onClick={() => setOpts((o) => ({ ...o, blend: b }))} className={segItem(opts.blend === b)}>
                    {b ? "Multi-body" : "One body"}
                  </button>
                ))}
              </div>
              {opts.blend && <p className="text-xs text-neutral-500">Combine the body photos into one body.</p>}
            </div>
          )}

          <Nav
            onBack={() => go(2)}
            next={() => go(4)}
            nextLabel="Continue"
            nextDisabled={!bodies.length || [body1, body2, body3].some((b) => b?.busy)}
            note={!bodies.length ? "Add at least one body photo to continue." : undefined}
          />
        </StepCard>
      )}

      {step === 4 && character && (
        <StepCard
          n={4}
          title={generation ? "Make the reference sheet" : "Your reference sheet prompt"}
          intro={`${character.name}'s face from ${face?.isSheet ? "her face sheet" : "her photo"} goes onto the body in your photos, shown in a black bikini from four views: front, three-quarter, side and back.`}
        >
          <label className="flex items-start gap-2.5 text-sm text-neutral-300">
            <input type="checkbox" className="mt-1" checked={opts.noTattoos} onChange={(e) => setOpts((o) => ({ ...o, noTattoos: e.target.checked }))} />
            <span>
              No tattoos
              <span className="block text-xs text-neutral-500">Also turns off tattoos for this character in future generations.</span>
            </span>
          </label>
          <BodyTunePanel value={tune} photos={bodies.map((_, i) => `@image${i + 2}`).join(" ") || "@image2"} onChange={setTune} />
          <SheetDirection kind="body" value={bodyDirection} onChange={setBodyDirection} />
          {generation ? (
            face && bodies.length ? (
              <GenerateImage
                key={`body-${character.id}-${bodyPaths.join(",")}`}
                prompt="Face and body sheet"
                characterId={character.id}
                extraPaths={face.generation ? bodyPaths : [face.path as string, ...bodyPaths]}
                meta={{ sheet: { kind: "body", hasSheet: face.isSheet, ...sheetOpts }, ...(face.generation ? { sourceGeneration: face.generation } : {}) }}
                kind="reference_sheet"
                aspectRatio={SHEET_ASPECT_RATIO.body}
                defaultResolution="2k"
                actionLabel="Make face and body sheet"
                renderActions={(r) => (
                  <SaveSheet character={character} slot="body_sheet" generationId={r.generationId} current={savedBody} onSaved={(img) => setSaved((s) => ({ ...s, [character.id]: { ...s[character.id], body: img } }))} />
                )}
              />
            ) : (
              <p className="text-sm text-amber-300">Go back and add a face and at least one body photo first.</p>
            )
          ) : (
            <>
              <PromptCard prompt={sheetPrompts(!!face?.isSheet, bodies.length || 1, sheetOpts).body} items={bodyAttach} />
              <div className="rounded-2xl border border-dashed border-neutral-700 p-3">
                <PhotoDrop
                  title="Made it? Add the finished sheet here"
                  hint={`It's saved as ${character.name}'s body sheet.`}
                  photo={bodySheetUpload}
                  onPick={(f) => void pickBodySheetFile(f, character.id)}
                  onClear={() => removeSheet("body")}
                />
              </div>
            </>
          )}

          {doneSheet && (
            <div role="status" className="animate-pop-in rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
              <p className="font-display text-lg font-bold text-emerald-200">{character.name}&apos;s sheets are saved</p>
              <p className="mt-1 text-sm text-neutral-300">One last step: build her profile, so every prompt locks in her identity.</p>
            </div>
          )}

          {/* The way out of the wizard appears once her body sheet is saved: straight to her page to build the profile. */}
          <Nav
            onBack={() => go(3)}
            next={doneSheet ? () => (window.location.href = `/characters/${character.id}?from=wizard`) : undefined}
            nextLabel="Build Profile"
          />
        </StepCard>
      )}
    </div>
  );
}
