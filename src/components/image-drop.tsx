"use client";

import { ViewPhoto } from "@/components/view-photo";
import { useRef, useState } from "react";
import { clipboardImages, usePasteTarget } from "@/components/paste-router";
import { readClipboardImages } from "@/lib/clipboard";
import { PasteIcon, UploadIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useCropQueue } from "@/components/photo-cropper";
import { useDropTarget, useFileDrag } from "@/components/file-drag";

/** The empty-picture mark: a framed plus. */
function AddMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} fill-none stroke-current`} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  );
}

/** The ✕ in the corner of a picture that empties its box. Sits inside a `relative` wrapper. */
export function RemoveButton({
  label,
  onClick,
  small = false,
}: {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  /** Small thumbnails: a smaller button hung off the corner, so the picture stays visible. */
  small?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title="Remove"
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      className={`absolute z-10 flex items-center justify-center rounded-full bg-neutral-950/85 text-white ring-1 ring-white/20 backdrop-blur-sm transition-all hover:bg-brand-500 hover:ring-brand-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 active:scale-90 ${small ? "-right-2 -top-2 h-7 w-7 shadow-md sm:h-6 sm:w-6" : "right-1 top-1 h-8 w-8 sm:h-7 sm:w-7"}`}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true" className={`fill-none stroke-current ${small ? "h-3.5 w-3.5" : "h-4 w-4"}`} strokeWidth="2.2" strokeLinecap="round">
        <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
      </svg>
    </button>
  );
}

// One image: click anywhere on it, drop, or paste (Ctrl+V while focused). The parent decides what to do with the file.
// "row" (the default) is one compact line: picture, title, button. "tile" stacks them, for a row of several side by side.
export function ImageDrop({
  title,
  hint,
  preview,
  disabled,
  onPick,
  layout = "row",
  multiple = false,
  gallery,
  full = false,
  onClear,
  crop,
}: {
  title: string;
  hint?: string;
  preview?: string;
  disabled?: boolean;
  onPick: (file: File) => void;
  layout?: "row" | "tile";
  /** Several images at once: `onPick` is called once per image file (the parent applies any limit). */
  multiple?: boolean;
  /** Replaces the single picture: what is already in the box (thumbnails), shown inside the drop area. */
  gallery?: React.ReactNode;
  /** The box is at its limit: it stays on screen but no longer takes images. */
  full?: boolean;
  /** Shows a remove (×) button on the picture: the parent empties the box. */
  onClear?: () => void;
  /** Offers an optional crop (with Skip) before `onPick`; the value is the cropper's title. */
  crop?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pasteError, setPasteError] = useState<string>();
  const box = useRef<HTMLElement>(null);
  const queue = useCropQueue((files) => files.forEach((f) => onPick(f)), crop);
  usePasteTarget(box, (f) => take(f), disabled || queue.active);
  const take = (files: FileList | File[] | null) => {
    if (full) return;
    const images = files ? Array.from(files).filter((x) => x.type.startsWith("image/")) : [];
    const picked = multiple ? images : images.slice(0, 1);
    if (crop) queue.start(picked);
    else for (const f of picked) onPick(f);
  };
  const open = () => {
    if (!disabled && !full) input.current?.click();
  };
  // Lights up while a file is dragged over the page; glows with "Drop to add" when it is over this box.
  const fileDrag = useFileDrag();
  const target = useDropTarget();
  const armed = fileDrag && !disabled && !full && !queue.active;
  const over = armed && target.over;
  const tile = layout === "tile";
  const clearable = !!preview && !!onClear && !disabled;
  const clear = () => {
    onClear?.();
    setPasteError(undefined);
    box.current?.focus();
  };
  const picture = preview ? (
    <div className={`relative ${tile ? "h-full w-full" : "h-20 w-20"}`}>
      <ViewPhoto url={preview} title={title} className="h-full w-full rounded-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="" className="h-full w-full animate-pop-in rounded-lg object-cover ring-1 ring-white/10" />
      </ViewPhoto>
      {clearable && (
        <RemoveButton
          label={`Remove ${title.toLowerCase()}`}
          onClick={clear}
        />
      )}
    </div>
  ) : (
    <div className={`flex items-center justify-center rounded-lg bg-neutral-950/50 text-neutral-500 transition-colors group-hover:text-brand-400 ${tile ? "h-full w-full" : "h-20 w-20"}`}>
      <AddMark className={tile ? "h-9 w-9" : "h-7 w-7"} />
    </div>
  );
  return (
    <section
      ref={box}
      className={`dropzone group relative min-w-0 cursor-pointer ${over ? "dropzone-over" : armed ? "dropzone-armed" : ""} ${tile ? "flex flex-col gap-2.5 p-3 max-sm:gap-1.5 max-sm:rounded-2xl max-sm:p-1.5" : gallery ? "flex flex-col items-stretch gap-3 p-3 max-sm:p-2.5" : "flex items-center gap-4 p-3 max-sm:gap-3 max-sm:p-2.5"} ${disabled ? "cursor-not-allowed opacity-60" : full ? "cursor-default" : ""}`}
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        } else if (clearable && (e.key === "Delete" || e.key === "Backspace")) {
          e.preventDefault();
          clear();
        }
      }}
      onPaste={(e) => take(clipboardImages(e.clipboardData))}
      {...target.handlers}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        target.reset();
        take(e.dataTransfer.files);
      }}
    >
      {over && (
        <div aria-hidden="true" className="absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-[inherit] bg-neutral-950/70 text-sm font-semibold text-white backdrop-blur-[2px]">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500">
            <UploadIcon className="h-5 w-5" />
          </span>
          {preview && !multiple ? "Drop to replace" : "Drop to add"}
        </div>
      )}
      {gallery ? <div className="w-full">{gallery}</div> : tile ? <div className="h-28 w-full max-sm:h-auto max-sm:aspect-square sm:h-32">{picture}</div> : <div className="shrink-0">{picture}</div>}
      <div className={`flex min-w-0 flex-1 ${tile ? "items-start justify-between gap-2 max-sm:flex-col max-sm:items-stretch max-sm:gap-1.5" : "items-center justify-between gap-3"}`}>
        <div className="min-w-0">
          <h2 className={`truncate text-sm font-semibold ${tile ? "max-sm:px-1 max-sm:text-xs" : ""}`}>{title}</h2>
          <p className={`line-clamp-2 text-xs text-neutral-500 ${tile ? "max-sm:hidden" : ""}`}>{hint ?? "Drag & drop, click, or paste with Ctrl+V. JPEG, PNG or WebP."}</p>
          {pasteError && <p role="alert" className="mt-1 text-xs text-amber-300">{pasteError}</p>}
        </div>
        <div className={`flex shrink-0 gap-1.5 ${tile ? "max-sm:[&>*]:flex-1" : ""}`}>
          {/* Phones have no Ctrl+V: this reads the clipboard. */}
          <button
            type="button"
            disabled={disabled || full}
            aria-label={`Paste ${title.toLowerCase()} from the clipboard`}
            title="Paste from the clipboard"
            onClick={async (e) => {
              e.stopPropagation();
              try {
                take((await readClipboardImages()).slice(0, 1));
                setPasteError(undefined);
              } catch (err) {
                setPasteError(err instanceof Error ? err.message : "Couldn't paste.");
              }
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-700 bg-neutral-800/70 text-neutral-200 transition-all hover:border-brand-500/60 hover:text-white active:scale-95 disabled:opacity-50 sm:h-8 sm:w-8"
          >
            <PasteIcon className="h-[18px] w-[18px]" />
          </button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled || full}
            className={tile ? "max-sm:h-9 max-sm:px-0" : "max-sm:h-9"}
            aria-label={tile ? `Upload ${title.toLowerCase()}` : undefined}
            onClick={(e) => {
              e.stopPropagation();
              open();
            }}
          >
            {tile ? (
              <>
                <UploadIcon className="h-[18px] w-[18px] sm:hidden" />
                <span className="max-sm:hidden">{preview ? "Replace" : "Add image"}</span>
              </>
            ) : preview ? "Replace" : <><span className="sm:hidden">Upload</span><span className="max-sm:hidden">Add image</span></>}
          </Button>
        </div>
      </div>
      {queue.cropper}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple={multiple}
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
    </section>
  );
}
