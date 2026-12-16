"use client";

import { RemoveButton } from "@/components/image-drop";
import { PhotoCropper, useCropQueue } from "@/components/photo-cropper";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clipboardImages, usePasteTarget } from "@/components/paste-router";
import { Button } from "@/components/ui/button";
import { UploadIcon } from "@/components/icons";
import { useDropTarget, useFileDrag } from "@/components/file-drag";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { requestUpload, removeCharacterImage, removePendingImage, reorderReferences } from "@/app/(app)/characters/media-actions";
import type { UploadSlot } from "@/lib/images";
import { viewImage } from "@/lib/panel-events";

const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function uploadImage(file: File, slot: UploadSlot, characterId?: string): Promise<string> {
  if (!TYPES.includes(file.type)) throw new Error("Use a JPEG, PNG or WebP image");
  if (file.size > MAX_BYTES) throw new Error("Image is over 15 MB");
  const ticket = await requestUpload();
  if ("error" in ticket) throw new Error(ticket.error);
  const { error } = await createBrowserSupabase().storage.from("character-media").uploadToSignedUrl(ticket.path, ticket.token, file);
  if (error) throw new Error("Upload failed");
  const res = await fetch("/api/uploads/finalize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rawPath: ticket.path, slot, characterId }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Upload failed");
  return json.path as string;
}

export interface SlotImage {
  path: string;
  url: string;
}

/**
 * One upload box. With a characterId it saves straight onto that character. Without one (the
 * new-character page) it keeps the uploaded images in the parent through `draft`, and they are
 * attached when the character is saved.
 */
export function ImageSlot({
  label,
  slot,
  characterId,
  images,
  draft,
  max = 1,
  hint,
  tail,
  footer,
}: {
  label: string;
  slot: Exclude<UploadSlot, "target">;
  characterId?: string;
  /** Existing images with a signed preview URL (saved characters). */
  images?: SlotImage[];
  /** New-character page: images held in the form until it is saved. */
  draft?: { images: SlotImage[]; onChange: (images: SlotImage[]) => void };
  max?: number;
  hint?: string;
  /** Shown after the photos (and the Drop more tile), such as the Vibes shoot tile on her reference photos. */
  tail?: React.ReactNode;
  /** Shown at the bottom of the box, such as the "She has tattoos" checkbox on her body sheet. */
  footer?: React.ReactNode;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // How many photos are on their way up: each shows a spinner tile.
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string>();
  // Reference photos can be dragged into a new order; the first one is her cover. `local` shows the new order at once, until the saved one arrives.
  const [local, setLocal] = useState<SlotImage[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const savedOrder = (images ?? []).map((i) => i.path).join("|");
  useEffect(() => setLocal(null), [savedOrder]);
  const current = draft ? draft.images : (local ?? images ?? []);
  const sortable = slot === "reference" && max > 1 && current.length > 1;

  async function move(from: string, to: string) {
    if (from === to) return;
    const next = [...current];
    const a = next.findIndex((i) => i.path === from);
    const b = next.findIndex((i) => i.path === to);
    if (a < 0 || b < 0) return;
    const [item] = next.splice(a, 1);
    next.splice(b, 0, item);
    if (draft) return draft.onChange(next);
    if (!characterId) return;
    setLocal(next);
    const res = await reorderReferences(characterId, next.map((i) => i.path));
    if (res?.error) {
      setLocal(null);
      setError(res.error);
    } else {
      router.refresh();
      window.dispatchEvent(new Event("character-images-changed"));
    }
  }

  // Her profile photo is cropped and zoomed first (owner, Dec 2026); the cropped square is what's uploaded.
  const [cropping, setCropping] = useState<File | null>(null);
  const queue = useCropQueue((files) => void upload(files), "Crop reference photo");

  function add(files: FileList | File[] | null) {
    if (!files?.length) return;
    if (slot === "profile_photo") {
      const file = Array.from(files)[0];
      if (!TYPES.includes(file.type)) return setError("Use a JPEG, PNG or WebP image");
      setError(undefined);
      setCropping(file);
      if (input.current) input.current.value = "";
      return;
    }
    if (slot === "reference") {
      // Optional crop for each photo first (owner, Dec 2026); Skip keeps a photo whole.
      const room = max === 1 ? 1 : max - current.length;
      const picked = Array.from(files).filter((f) => TYPES.includes(f.type)).slice(0, room);
      if (input.current) input.current.value = "";
      if (!picked.length) return setError("Use a JPEG, PNG or WebP image");
      setError(undefined);
      return queue.start(picked);
    }
    void upload(files);
  }

  async function upload(files: FileList | File[]) {
    setBusy(true);
    setError(undefined);
    const room = max === 1 ? 1 : max - current.length;
    const queued = Array.from(files).slice(0, room);
    setUploading(queued.length);
    try {
      let next = current;
      for (const file of queued) {
        const path = await uploadImage(file, slot, characterId);
        if (draft) {
          // A single-image box replaces its previous draft upload.
          if (max === 1) for (const old of next) await removePendingImage(old.path);
          next = max === 1 ? [{ path, url: URL.createObjectURL(file) }] : [...next, { path, url: URL.createObjectURL(file) }];
        }
        setUploading((n) => Math.max(0, n - 1));
      }
      if (draft) draft.onChange(next);
      else {
        router.refresh();
        // The character page's floating Save listens for this.
        window.dispatchEvent(new Event("character-images-changed"));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      setUploading(0);
      if (input.current) input.current.value = "";
    }
  }

  async function remove(path: string) {
    setBusy(true);
    if (draft) {
      await removePendingImage(path);
      draft.onChange(draft.images.filter((i) => i.path !== path));
    } else if (characterId) {
      await removeCharacterImage(characterId, slot, path);
      router.refresh();
      window.dispatchEvent(new Event("character-images-changed"));
    }
    setBusy(false);
  }

  const full = max > 1 && current.length >= max;
  const box = useRef<HTMLDivElement>(null);
  usePasteTarget(box, (f) => add(f), full || busy || !!cropping || queue.active);
  // Drag & drop feedback: every box that can take a photo lights up while a file is dragged over the page, and the one
  // under the pointer glows. Touch screens can't drag files in, so they only get the Upload button.
  const fileDrag = useFileDrag();
  const target = useDropTarget();
  const armed = fileDrag && !full && !busy && !cropping && !queue.active;
  const fileOver = armed && target.over;
  const open = () => input.current?.click();
  const noun = max > 1 ? "photos" : "a photo";
  return (
    <div
      ref={box}
      className={`@container flex min-w-0 flex-col gap-2 dropzone p-4 max-sm:p-3 ${fileOver ? "dropzone-over" : armed ? "dropzone-armed" : ""}`}
      onPaste={(e) => add(clipboardImages(e.clipboardData))}
      {...target.handlers}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        target.reset();
        if (dragging) return; // moving one of her photos, not adding a file
        add(e.dataTransfer.files);
      }}
      tabIndex={0}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 max-sm:flex-col max-sm:items-start max-sm:gap-1.5">
        <span className="text-sm font-semibold max-sm:text-[13px] max-sm:leading-tight">{label}</span>
        {!full && (
          <Button type="button" size="sm" variant="secondary" disabled={busy} className="max-sm:h-10 max-sm:w-full" onClick={open}>
            {!busy && <UploadIcon className="h-[18px] w-[18px] sm:hidden" />}
            {busy ? "Uploading..." : current.length && max === 1 ? "Replace" : "Upload"}
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={max > 1}
        className="hidden"
        onChange={(e) => add(e.target.files)}
      />
      {hint && <p className="text-xs text-neutral-500 max-sm:hidden">{hint}</p>}
      {sortable && <p className="text-xs text-neutral-500">Drag to reorder (or use the buttons on a touch screen). The first photo is her cover.</p>}
      {/* Empty box: a big drop area (mouse only; phones use the Upload button). In a narrow box (the phone photo, the
          three Identity slots) the icon sits above centred text and the small print is shortened; from 20rem wide the
          icon sits beside it. */}
      {current.length === 0 && !uploading && (
        <button
          type="button"
          tabIndex={-1}
          onClick={open}
          disabled={busy}
          className={`drop-area mt-1 flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-xl px-3 py-3 text-center @xs:flex-row @xs:gap-3.5 @xs:px-4 @xs:text-left max-sm:hidden [@media(pointer:coarse)]:hidden ${fileOver ? "drop-area-over" : armed ? "drop-area-armed" : ""}`}
        >
          <span className="drop-area-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl @xs:h-11 @xs:w-11">
            <UploadIcon className="h-5 w-5 @xs:h-[22px] @xs:w-[22px]" />
          </span>
          <span className="min-w-0">
            <span className="drop-area-title block text-balance text-sm font-semibold leading-snug">
              {fileOver ? `Drop to add as ${label.replace(/\s*\(.*\)$/, "").toLowerCase()}` : armed ? "Drop here" : `Drag & drop ${noun} here`}
            </span>
            {!armed && <span className="hidden text-xs text-neutral-500 @xs:block">or press Upload · paste with Ctrl+V · JPEG, PNG or WebP, up to 15 MB</span>}
            {!armed && <span className="mt-0.5 block text-[11px] leading-snug text-neutral-500 @xs:hidden">or click · paste · up to 15 MB</span>}
            {fileOver && <span className="block text-xs text-brand-300">Release to upload</span>}
          </span>
        </button>
      )}
      {(current.length > 0 || uploading > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {current.map((img, idx) => (
            <div
              key={img.path}
              className={`relative rounded-xl transition ${sortable ? "cursor-grab active:cursor-grabbing" : ""} ${dragging === img.path ? "opacity-40" : ""} ${over === img.path && dragging !== img.path ? "ring-2 ring-white/60" : ""}`}
              draggable={sortable && !busy}
              onDragStart={(e) => {
                setDragging(img.path);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", img.path);
              }}
              onDragOver={(e) => {
                if (dragging) {
                  e.preventDefault();
                  setOver(img.path);
                }
              }}
              onDrop={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.stopPropagation();
                const from = dragging;
                setDragging(null);
                setOver(null);
                void move(from, img.path);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
            >
              {/* Opens full size in the viewer. */}
              <button
                type="button"
                onClick={() =>
                  viewImage({
                    url: img.url,
                    title: current.length > 1 ? `${label} · ${current.indexOf(img) + 1}` : label,
                    // Her images in this box, so the viewer's arrow keys step through them.
                    gallery: current.map((x, i) => ({ url: x.url, title: current.length > 1 ? `${label} · ${i + 1}` : label })),
                  })
                }
                aria-label={`View ${label.toLowerCase()} full size`}
                className="block cursor-zoom-in rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={label} className={`thumb h-24 w-24 animate-pop-in object-cover object-top max-sm:h-[4.5rem] max-sm:w-[4.5rem] 2xl:h-28 2xl:w-28 ${slot === "reference" && idx === 0 ? "ring-2 ring-brand-400 shadow-[0_0_18px_-2px_rgb(244_63_94/0.6)]" : "ring-1 ring-white/10"}`} draggable={false} />
              </button>
              {/* Touch screens can't drag: buttons instead (hidden for a mouse). */}
              {sortable && idx > 0 && (
                <>
                  <button type="button" aria-label="Make cover photo" disabled={busy} onClick={() => move(img.path, current[0].path)} className="absolute left-1 top-1 hidden h-7 w-7 items-center justify-center rounded-full bg-black/65 text-sm text-white [@media(pointer:coarse)]:flex">★</button>
                  <button type="button" aria-label="Move earlier" disabled={busy} onClick={() => move(img.path, current[idx - 1].path)} className="absolute bottom-1 left-1 hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white [@media(pointer:coarse)]:flex">‹</button>
                </>
              )}
              {sortable && idx > 0 && idx < current.length - 1 && (
                <button type="button" aria-label="Move later" disabled={busy} onClick={() => move(img.path, current[idx + 1].path)} className="absolute bottom-1 right-1 hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white [@media(pointer:coarse)]:flex">›</button>
              )}
              {sortable && idx === 0 && (
                <button type="button" aria-label="Move later" disabled={busy} onClick={() => move(img.path, current[1].path)} className="absolute bottom-1 right-1 z-10 hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white [@media(pointer:coarse)]:flex">›</button>
              )}
              {slot === "reference" && idx === 0 && (
                <span className="pointer-events-none absolute inset-x-1 top-1 rounded-md bg-brand-500/90 px-1 py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide text-white">Cover</span>
              )}
              {!busy && <RemoveButton label={`Remove ${label.toLowerCase()}${current.length > 1 ? ` ${idx + 1}` : ""}`} onClick={() => void remove(img.path)} small />}
            </div>
          ))}
          {Array.from({ length: uploading }, (_, i) => (
            <div key={`up${i}`} className="flex h-24 w-24 flex-col items-center justify-center gap-2 rounded-xl bg-neutral-900 text-[11px] text-neutral-400 ring-1 ring-white/10 max-sm:h-[4.5rem] max-sm:w-[4.5rem] 2xl:h-28 2xl:w-28">
              <span className="h-5 w-5 animate-spin rounded-full border-[3px] border-neutral-700 border-t-brand-500" aria-hidden="true" />
              Uploading…
            </div>
          ))}
          {max > 1 && !full && current.length + uploading < max && (
            <button
              type="button"
              tabIndex={-1}
              onClick={open}
              disabled={busy}
              className={`drop-area flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-xl text-center text-[11px] leading-tight 2xl:h-28 2xl:w-28 [@media(pointer:coarse)]:hidden ${fileOver ? "drop-area-over" : armed ? "drop-area-armed" : ""}`}
            >
              <UploadIcon className="drop-area-icon-plain h-[22px] w-[22px]" />
              {fileOver ? "Drop to add" : "Drop more"}
            </button>
          )}
          {tail}
          {max === 1 && current.length > 0 && !busy && (
            <span className={`ml-2 text-xs max-sm:hidden [@media(pointer:coarse)]:hidden ${fileOver ? "font-semibold text-brand-300" : "text-neutral-500"}`}>
              {fileOver ? "Drop to replace this photo" : "Drop a new photo on this box to replace it"}
            </span>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {footer}
      {queue.cropper}
      {cropping && (
        <PhotoCropper
          file={cropping}
          title={`Crop ${label.toLowerCase()}`}
          onCancel={() => setCropping(null)}
          onDone={(f) => {
            setCropping(null);
            void upload([f]);
          }}
        />
      )}
    </div>
  );
}
