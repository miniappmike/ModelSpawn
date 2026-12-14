"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PhotoCropper } from "@/components/photo-cropper";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { uploadListingAvatar, pickCharacterAvatar } from "@/app/(app)/characters/[id]/listing-actions";
import type { AvatarSource } from "@/lib/marketplace/avatar";
import type { Result } from "@/lib/marketplace/admin-guard";

/**
 * The listing editor's "Profile photo": the round picture on the marketplace bubbles, her card and the homepage. Either
 * her character's profile photo or one the owner uploads; both go through the round cropper ("Adjust crop").
 * Until one is saved she gets her character's photo when she's published.
 */
export function ListingAvatarPicker({
  listingId,
  avatar,
  characterPhoto,
  disabled = false,
}: {
  listingId: string;
  avatar: { url: string; source: AvatarSource } | null;
  /** Her character's profile photo (a link), or null when she has none. */
  characterPhoto: string | null;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(avatar);
  const [cropping, setCropping] = useState<{ file: File; source: AvatarSource } | null>(null);
  const [lastUpload, setLastUpload] = useState<File | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  // Nothing saved yet: her character's photo is what she'll get, so it shows as picked.
  const source: AvatarSource | null = current?.source ?? (characterPhoto ? "character" : null);
  const shown = current?.url ?? characterPhoto;

  const save = (r: Promise<Result<{ url: string; source: AvatarSource }>>) =>
    start(async () => {
      setError(undefined);
      const res = await r;
      if (!res.ok) return setError(res.error);
      setCurrent({ url: res.url, source: res.source });
      router.refresh();
    });

  const characterPick = () => save(pickCharacterAvatar(listingId));
  const upload = (file: File, as: AvatarSource) => {
    const fd = new FormData();
    fd.set("file", file);
    fd.set("source", as);
    save(uploadListingAvatar(listingId, fd));
  };
  async function adjust() {
    setError(undefined);
    // An upload from this visit is re-cropped from the original; otherwise from her character's photo or the saved one.
    if (source === "upload" && lastUpload) return setCropping({ file: lastUpload, source: "upload" });
    const url = source === "character" ? characterPhoto : current?.url;
    if (!url) return input.current?.click();
    try {
      const blob = await (await fetch(url)).blob();
      setCropping({ file: new File([blob], "profile.jpg", { type: blob.type || "image/jpeg" }), source: source ?? "upload" });
    } catch {
      setError("Couldn't open that photo. Try again.");
    }
  }

  const pill = (on: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-50",
      on ? "bg-brand-500/15 text-white ring-1 ring-brand-500/70 ring-inset" : "text-neutral-300 ring-1 ring-neutral-700 ring-inset hover:ring-neutral-500",
    );

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-neutral-800 bg-neutral-900 p-3.5">
      <span className="relative block h-[4.75rem] w-[4.75rem] shrink-0 rounded-full bg-gradient-to-br from-[#ff5fa2] to-brand-600 p-[3px]">
        <span className="block h-full w-full overflow-hidden rounded-full border-[3px] border-neutral-900 bg-neutral-800">
          {shown && (
            // eslint-disable-next-line @next/next/no-img-element -- signed storage link
            <img src={shown} alt="" className="h-full w-full object-cover" />
          )}
        </span>
        {pending && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55">
            <Spinner />
          </span>
        )}
      </span>
      <div className="min-w-[12rem] flex-1">
        <p className="text-sm font-semibold text-neutral-50">Profile photo</p>
        <p className="mt-0.5 text-xs text-neutral-400">Her round photo on the marketplace, her card and the homepage.</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button type="button" disabled={disabled || pending || !characterPhoto} onClick={characterPick} aria-pressed={source === "character"} className={pill(source === "character")} title={characterPhoto ? undefined : "Her character has no profile photo yet"}>
            {source === "character" && <span aria-hidden="true">✓</span>}
            Her character photo
          </button>
          <button type="button" disabled={disabled || pending} onClick={() => input.current?.click()} aria-pressed={source === "upload"} className={pill(source === "upload")}>
            {source === "upload" && <span aria-hidden="true">✓</span>}
            {source === "upload" ? "Your own photo" : "Upload your own"}
          </button>
          {shown && (
            <button type="button" disabled={disabled || pending} onClick={() => void adjust()} className="h-9 px-1.5 text-[13px] font-semibold text-brand-400 hover:text-brand-300 disabled:opacity-50">
              Adjust crop
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-2 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setLastUpload(f);
          setCropping({ file: f, source: "upload" });
        }}
      />
      {cropping && (
        <PhotoCropper
          file={cropping.file}
          title="Crop her profile photo"
          mode="avatar"
          onCancel={() => setCropping(null)}
          onDone={(f) => {
            const as = cropping.source;
            setCropping(null);
            upload(f, as);
          }}
        />
      )}
    </div>
  );
}
