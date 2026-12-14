"use client";

import { usageChanged } from "@/lib/panel-events";
import { TokenCost } from "@/components/token-icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_REFERENCE_PHOTOS } from "@/lib/reference-limits";
import { ImageSlot, type SlotImage } from "@/components/image-slot";
import { useToast } from "@/components/toast";
import { PROFILE_FIELDS, type CharacterProfile } from "@/lib/characters";
import type { CharacterFormState } from "@/app/(app)/characters/actions";
import { buildProfile, saveProfile } from "@/app/(app)/characters/ai-actions";
import { tokenGate } from "@/components/out-of-tokens";

type Initial = {
  name?: string;
  always_keep?: string | null;
  height?: string | null;
  weight?: string | null;
  lore?: string | null;
  profile?: CharacterProfile;
};

export function CharacterForm({
  action,
  initial = {},
  submitLabel,
  characterId,
  canBuildProfile = false,
  buildsLeft = null,
  buildCredits = null,
  buildsTotal,
  fromWizard = false,
}: {
  action: (state: CharacterFormState, formData: FormData) => Promise<CharacterFormState>;
  initial?: Initial;
  submitLabel: string;
  /** Set on the edit page, enables "Build profile from images". */
  characterId?: string;
  canBuildProfile?: boolean;
  /** Free plan: profile builds left. `null` means unlimited. */
  buildsLeft?: number | null;
  /** What a profile build costs on the platform's key; null with their own key. */
  buildCredits?: number | null;
  buildsTotal?: number;
  /** Arrived straight from the Create Model wizard: point at Build profile, the last step. */
  fromWizard?: boolean;
}) {
  const router = useRouter();
  const [state, formAction, pendingAction] = useActionState(action, {});
  const [submitting, startSubmit] = useTransition();
  const pending = pendingAction || submitting;
  const [dirty, setDirty] = useState(false);
  // Image boxes on the edit page sit outside this form: they announce uploads, removals and reordering.
  useEffect(() => {
    const on = () => setDirty(true);
    window.addEventListener("character-images-changed", on);
    return () => window.removeEventListener("character-images-changed", on);
  }, []);
  const formId = useId();
  // createPortal needs document.body, which only exists after the first render in the browser.
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  // New-character page only: images uploaded before the character exists, attached on save.
  const [draft, setDraft] = useState<{ profile_photo: SlotImage[]; face_sheet: SlotImage[]; body_sheet: SlotImage[]; reference: SlotImage[] }>({
    profile_photo: [],
    face_sheet: [],
    body_sheet: [],
    reference: [],
  });
  const [profile, setProfile] = useState<CharacterProfile>(initial.profile ?? {});
  const canBuildDraft = draft.face_sheet.length + draft.body_sheet.length + draft.reference.length > 0;
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string>();
  const { toast, show } = useToast();
  // An edit saved in place: green toast, and the floating Save goes away until the next change.
  useEffect(() => {
    if (!state.saved) return;
    setDirty(false);
    show("Save successful!");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.saved]);
  // From the wizard: a toast and a glowing Build profile button (until it's pressed), scrolled into view.
  const wizardToast = useToast(8000);
  const [nudge, setNudge] = useState(false);
  const buildRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!fromWizard || !characterId) return;
    wizardToast.show("Last step: tap Build profile to lock in her identity.");
    setNudge(true);
    buildRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // A refresh shouldn't show it again.
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromWizard, characterId]);

  // A rebuild over a profile she already has isn't saved straight away: it waits here for Save character / Cancel.
  const [review, setReview] = useState<CharacterProfile | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string>();

  async function build() {
    if (!characterId || buildsLeft === 0) return;
    setNudge(false);
    const hasText = Object.values(profile).some((v) => v?.trim());
    setBuilding(true);
    setBuildError(undefined);
    // The page re-renders when the build is saved (the server action revalidates it) and the browser jumps to the top: put it back.
    const scrollY = window.scrollY;
    const result = await buildProfile(characterId, { review: hasText });
    setBuilding(false);
    const restore = () => window.scrollTo({ top: scrollY, behavior: "instant" });
    for (const ms of [0, 50, 150, 400, 800]) setTimeout(restore, ms);
    if (result.ok && hasText) {
      setReviewError(undefined);
      setReview(result.profile);
    } else if (result.ok) {
      setProfile(result.profile);
      show("Profile saved. You can generate it again if you want a different take.");
    } else if (result.redirectTo) {
      router.push(result.redirectTo);
      return;
    } else {
      setBuildError(tokenGate(result.error));
    }
    usageChanged(); // the tokens in the header
  }

  async function keepReview() {
    if (!characterId || !review) return;
    setSavingReview(true);
    setReviewError(undefined);
    const scrollY = window.scrollY;
    const result = await saveProfile(characterId, review);
    setSavingReview(false);
    const restore = () => window.scrollTo({ top: scrollY, behavior: "instant" });
    for (const ms of [0, 50, 150, 400, 800]) setTimeout(restore, ms);
    if (!result.ok) {
      setReviewError(result.error);
      return;
    }
    setProfile(result.profile);
    setReview(null);
    show("Profile saved. You can generate it again if you want a different take.");
  }

  return (
    <form
      id={formId}
      // Any typing or choice inside the form (inputs bubble up) marks it as changed.
      onInput={() => setDirty(true)}
      onChange={() => setDirty(true)}
      // Submitting through a transition keeps what was typed if the save is refused (React would otherwise clear the form).
      onSubmit={(e) => {
        e.preventDefault();
        // Passing the submitter includes the clicked button, which is how "Save and build profile" is told apart.
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startSubmit(() => formAction(data));
      }}
      className="flex max-w-2xl flex-col gap-5 lg:max-w-none"
    >
      {toast}
      {wizardToast.toast}
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" defaultValue={initial.name} required maxLength={80} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="always_keep">Always keep</Label>
          <Input id="always_keep" name="always_keep" defaultValue={initial.always_keep ?? ""} placeholder="e.g. gold chain" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="height">Height</Label>
          <Input id="height" name="height" defaultValue={initial.height ?? ""} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="weight">Weight</Label>
          <Input id="weight" name="weight" defaultValue={initial.weight ?? ""} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="lore">Notes</Label>
        <Textarea id="lore" name="lore" defaultValue={initial.lore ?? ""} />
      </div>

      {!characterId && (
        <fieldset className="panel flex flex-col gap-3 p-5">
          <legend className="rounded-full border border-neutral-700 bg-neutral-900 px-3 py-0.5 text-sm font-semibold">Images <span className="font-normal text-neutral-500">optional</span></legend>
          <p className="text-sm text-neutral-400">Add them now or later: drag & drop, upload or paste. Photo metadata (location, device) is stripped on upload.</p>
          <ImageSlot label="Profile photo" slot="profile_photo" hint="For display only, never sent to an AI model." draft={{ images: draft.profile_photo, onChange: (v) => setDraft((d) => ({ ...d, profile_photo: v })) }} />
          <ImageSlot label="Face sheet" slot="face_sheet" hint="A sheet of the face from several angles, or one clear face photo." draft={{ images: draft.face_sheet, onChange: (v) => setDraft((d) => ({ ...d, face_sheet: v })) }} />
          <ImageSlot label="Body sheet" slot="body_sheet" hint="Front, back and side of the body." draft={{ images: draft.body_sheet, onChange: (v) => setDraft((d) => ({ ...d, body_sheet: v })) }} />
          <ImageSlot label={`Reference images (up to ${MAX_REFERENCE_PHOTOS})`} slot="reference" max={MAX_REFERENCE_PHOTOS} hint="Optional: you don't need to find photos. Later, press Pin It under her best generated images to add them here." draft={{ images: draft.reference, onChange: (v) => setDraft((d) => ({ ...d, reference: v })) }} />
          {draft.profile_photo.map((i) => <input key={i.path} type="hidden" name="image_profile_photo" value={i.path} />)}
          {draft.face_sheet.map((i) => <input key={i.path} type="hidden" name="image_face_sheet" value={i.path} />)}
          {draft.body_sheet.map((i) => <input key={i.path} type="hidden" name="image_body_sheet" value={i.path} />)}
          {draft.reference.map((i) => <input key={i.path} type="hidden" name="image_reference" value={i.path} />)}
        </fieldset>
      )}

      <fieldset className={characterId ? "flex flex-col gap-4 border-t border-neutral-800 pt-5" : "panel flex flex-col gap-4 p-5"}>
        <legend className={characterId ? "float-left mb-1 w-full text-sm font-semibold uppercase tracking-[0.14em] text-brand-300" : "rounded-full border border-neutral-700 bg-neutral-900 px-3 py-0.5 text-sm font-semibold"}>Profile</legend>
        <p className="text-sm text-neutral-400">
          {characterId
            ? "Every prompt describes her from this profile. Build it from her images (it is saved straight away), then edit anything."
            : "Every prompt describes her from this profile. It is built from her images when you press Save and build profile."}
        </p>
        {characterId && (
          <div className="flex flex-col gap-2">
            {/* A callout so building her profile is the obvious next step. */}
              <div className="relative overflow-hidden rounded-2xl border border-brand-500/40 bg-[radial-gradient(circle_at_0%_0%,rgb(232_38_94/0.3),transparent_60%),radial-gradient(circle_at_100%_100%,rgb(91_91_246/0.25),transparent_60%)] p-5">
                <p className="font-display text-xl font-bold text-neutral-50">✦ Let AI write her profile</p>
                <p className="mt-1 text-sm text-neutral-300">Reads her sheets and photos and fills in every field below. You can edit anything after.</p>
                <Button ref={buildRef} type="button" onClick={build} disabled={building || !canBuildProfile || buildsLeft === 0} className={`glow-brand mt-4 ${nudge ? "animate-pulse ring-2 ring-brand-400/70 ring-offset-2 ring-offset-neutral-950" : ""} h-12 w-full rounded-xl bg-brand-500 text-base font-bold text-white hover:bg-brand-400 sm:w-auto sm:px-8`}>
                  {building ? "Building..." : <>Build profile from images{buildCredits ? <TokenCost n={buildCredits} onPink /> : null}</>}
                </Button>
              </div>

            {!canBuildProfile && <p className="text-xs text-neutral-500">Upload a face sheet, body sheet or reference photo to enable this.</p>}
            {buildsLeft !== null && buildsTotal !== undefined && (
              <p className="text-xs text-neutral-500">
                Free plan: {buildsLeft} of {buildsTotal} profile generations left.
              </p>
            )}
            {buildError && <p role="alert" className="text-sm text-red-400">{buildError}</p>}
          </div>
        )}
        {/* A new character's profile is normally built from her images, so writing it by hand is tucked away. */}
        <details open={!!characterId} className="group">
          <summary className={characterId ? "hidden" : "cursor-pointer text-sm text-neutral-400 hover:text-neutral-200"}>Write it by hand instead</summary>
          <div className="flex flex-col gap-4 group-open:mt-3">
          {PROFILE_FIELDS.map(({ key, label, rows }) => (
            <div key={key} className="flex flex-col gap-1.5">
              <Label htmlFor={`profile_${key}`}>{label}</Label>
              <Textarea
                id={`profile_${key}`}
                name={`profile_${key}`}
                rows={rows}
                value={profile[key] ?? ""}
                onChange={(e) => setProfile((p) => ({ ...p, [key]: e.target.value }))}
              />
              {/* The AI likes to add jewellery she only wears now and then; whatever is here goes into every photo. */}
              {key === "signature_accessories" && (
                <p className="flex items-start gap-1.5 text-xs text-neutral-400">
                  <InfoDot />
                  <span>
                    <b className="font-semibold text-neutral-200">Double-check this box.</b> The AI sometimes adds rings, wristbands or bracelets that she doesn&apos;t wear in every photo. Delete anything you don&apos;t want, or it will show up in all her photos.
                  </span>
                </p>
              )}
            </div>
          ))}
          </div>
        </details>
      </fieldset>

      {!characterId && (
        <label className="flex items-start gap-2 text-sm text-neutral-300">
          <input type="checkbox" name="provenance" className="mt-1" required />
          I own or license any photos used for this character, or the character is invented.
        </label>
      )}

      {state.error && <p role="alert" className="text-sm text-red-400">{state.error}</p>}
      {!characterId && !canBuildDraft && (
        <p className="text-xs text-neutral-500">Add a face sheet, body sheet or reference image to save and build a profile in one step.</p>
      )}
      {!characterId && buildsLeft !== null && buildsTotal !== undefined && (
        <p className="text-xs text-neutral-500">Free plan: {buildsLeft} of {buildsTotal} profile generations left.</p>
      )}
      {review && portalReady && createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && !savingReview && setReview(null)}>
          <div role="alertdialog" aria-modal="true" aria-labelledby={`${formId}-review`} className="w-full max-w-md animate-pop-in rounded-t-2xl border border-neutral-700 bg-neutral-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left shadow-2xl sm:rounded-2xl">
            <h3 id={`${formId}-review`} className="font-display text-lg font-bold text-neutral-50">Save her new profile?</h3>
            <p className="mt-1 text-sm text-neutral-300">The AI wrote a new profile from her images. Save it to replace her current one, or cancel to keep the profile she has now.</p>
            <div className="mt-3 flex max-h-[min(46vh,340px)] flex-col gap-3 overflow-y-auto overscroll-contain rounded-xl border border-neutral-800 bg-neutral-950/60 p-3">
              {PROFILE_FIELDS.filter(({ key }) => review[key]?.trim()).map(({ key, label }) => (
                <div key={key} className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-300">{label}</span>
                  <span className="text-sm text-neutral-200">{review[key]}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-neutral-400"><InfoDot /><span>You can still edit any line after saving.</span></p>
            {reviewError && <p role="alert" className="mt-2 text-sm text-red-400">{reviewError}</p>}
            {/* Phones: Save on top, both full width and 48px tall; side by side from sm. */}
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={savingReview} onClick={() => setReview(null)} className="h-12 rounded-lg bg-neutral-800 px-3 text-sm font-semibold text-neutral-200 hover:bg-neutral-700 disabled:opacity-40 sm:h-10 sm:flex-1">Cancel</button>
              <button type="button" disabled={savingReview} onClick={keepReview} className="h-12 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-white hover:bg-brand-400 disabled:opacity-40 sm:h-10 sm:flex-1">
                {savingReview ? "Saving…" : "Save character"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {characterId && dirty && portalReady && createPortal(
        // Floating save: appears after the first change and stays on screen while scrolling (above the phone dock).
        // Portalled to <body> because a parent on this page (transform/filter/blur) traps `position: fixed` inside it;
        // the button reaches the form through its `form` attribute.
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 max-sm:bottom-[calc(var(--dock-clear)-0.25rem)] lg:bottom-6">
          <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-neutral-700 bg-neutral-900/95 py-2 pl-4 pr-2 shadow-2xl backdrop-blur">
            <span className="text-sm text-neutral-300">Unsaved changes</span>
            <Button type="submit" form={formId} disabled={pending}>{pending ? "Saving..." : submitLabel}</Button>
          </div>
        </div>,
        document.body,
      )}
      <div className="flex flex-wrap gap-2">
        {!characterId && <Button type="submit" disabled={pending}>{pending ? "Saving..." : submitLabel}</Button>}
        {!characterId && (
          <Button type="submit" name="build" value="1" variant="secondary" disabled={pending || !canBuildDraft || buildsLeft === 0}>
            {pending ? "Working..." : <>Save and build profile{buildCredits ? <TokenCost n={buildCredits} /> : null}</>}
          </Button>
        )}
        <Button asChild variant="outline"><Link href="/characters">Back</Link></Button>
      </div>
    </form>
  );
}

function InfoDot() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="mt-px h-3.5 w-3.5 flex-none text-brand-400">
      <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.25v3a.75.75 0 0 0 1.5 0v-3.25A1.25 1.25 0 0 0 9.5 9H9Z" clipRule="evenodd" />
    </svg>
  );
}
