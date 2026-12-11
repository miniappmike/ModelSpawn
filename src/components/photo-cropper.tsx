"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clampView, clampZoom, coverScale, cropRect, outputSize, zoomAround, MAX_ZOOM, MIN_ZOOM, type CropView } from "@/lib/crop";

/**
 * Crop and zoom a photo before it is uploaded (her profile photo). Drag to move; pinch, the
 * slider, the buttons or the mouse wheel to zoom; arrow keys and +/- work too. The saved image is
 * the square inside the frame; the circle shows how it looks as her round avatar.
 * A centred dialog on wider screens, a bottom sheet on phones.
 */
export function PhotoCropper({
  file,
  title = "Crop profile photo",
  onCancel,
  onDone,
}: {
  file: File;
  title?: string;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}) {
  const [src, setSrc] = useState<string>();
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [frame, setFrame] = useState(0);
  const [view, setView] = useState<CropView>({ zoom: 1, x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; zoom: number; mid: { x: number; y: number }; view: CropView } | null>(null);
  const frameRef = useRef(0);
  const [moving, setMoving] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    setNatural(null);
    setFailed(false);
    setView({ zoom: 1, x: 0, y: 0 });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // The frame's size follows the screen; keep the same part of the photo in it when it changes.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const next = el.clientWidth;
      const old = frameRef.current;
      if (!next || old === next) return;
      if (old) setView((v) => ({ ...v, x: (v.x * next) / old, y: (v.y * next) / old }));
      frameRef.current = next;
      setFrame(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const set = useCallback(
    (v: CropView) => {
      if (!natural || !frame) return;
      setView(clampView(v, natural.w, natural.h, frame));
    },
    [natural, frame],
  );

  const zoomTo = useCallback(
    (z: number, px = 0, py = 0) => {
      if (!natural || !frame) return;
      setView((v) => zoomAround(v, z, px, py, natural.w, natural.h, frame));
    },
    [natural, frame],
  );

  // Escape closes; the page behind doesn't scroll.
  useEffect(() => {
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", key);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("sheet-open");
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = before;
      document.documentElement.classList.remove("sheet-open");
    };
  }, [onCancel]);

  // The wheel needs a non-passive listener to stop the page zooming/scrolling.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const z = viewRef.current.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomTo(z, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomTo]);

  function local(e: React.PointerEvent) {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  function startGesture() {
    const pts = [...pointers.current.values()];
    if (pts.length >= 2) {
      const [a, b] = pts;
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: viewRef.current.zoom, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view: viewRef.current };
    } else if (pts.length === 1) {
      gesture.current = { dist: 0, zoom: viewRef.current.zoom, mid: pts[0], view: viewRef.current };
    } else gesture.current = null;
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!natural) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    setMoving(true);
    startGesture();
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current || !natural || !frame) return;
    pointers.current.set(e.pointerId, local(e));
    const pts = [...pointers.current.values()];
    const g = gesture.current;
    if (pts.length >= 2 && g.dist) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Zoom around where the fingers started, then follow the fingers as they move together.
      const z = zoomAround(g.view, g.zoom * (dist / g.dist), g.mid.x, g.mid.y, natural.w, natural.h, frame);
      set({ ...z, x: z.x + mid.x - g.mid.x, y: z.y + mid.y - g.mid.y });
    } else if (pts.length === 1) {
      set({ ...g.view, x: g.view.x + pts[0].x - g.mid.x, y: g.view.y + pts[0].y - g.mid.y });
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) setMoving(false);
    startGesture();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      set({ ...view, x: view.x + dx, y: view.y + dy });
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoomTo(view.zoom * 1.15);
    } else if (e.key === "-") {
      e.preventDefault();
      zoomTo(view.zoom / 1.15);
    }
  }

  async function save() {
    if (!natural || !frame || !img.current) return;
    setSaving(true);
    try {
      const r = cropRect(view, natural.w, natural.h, frame);
      const size = outputSize(r.size);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img.current, r.sx, r.sy, r.size, r.size, 0, 0, size, size);
      // PNG keeps a transparent background; anything else saves as a JPEG.
      const type = file.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.92));
      if (!blob) throw new Error("no blob");
      const name = file.name.replace(/\.[^.]+$/, "") + (type === "image/png" ? ".png" : ".jpg");
      onDone(new File([blob], name, { type }));
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  const k = natural && frame ? coverScale(natural.w, natural.h, frame) * view.zoom : 0;
  const pct = Math.round(((view.zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col justify-end sm:items-center sm:justify-center sm:p-6">
      <div aria-hidden="true" onClick={onCancel} className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-sm" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="crop-title"
        tabIndex={-1}
        className="relative mx-auto max-h-[96dvh] w-full max-w-[26rem] overflow-y-auto overscroll-contain border border-neutral-700/70 bg-neutral-900 px-[1.125rem] pt-4 text-left outline-none shadow-[0_40px_120px_-30px_rgb(0_0_0/0.95),inset_0_1px_0_rgb(255_255_255/0.06)] max-sm:animate-sheet-up max-sm:rounded-t-[1.75rem] max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:animate-pop-in sm:rounded-[1.75rem] sm:p-[1.375rem]"
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel"
          className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700/80 bg-neutral-800/80 text-neutral-300 transition-colors hover:bg-neutral-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
        >
          <X aria-hidden="true" className="h-[18px] w-[18px]" />
        </button>
        <div className="mb-4 pr-12">
          <h2 id="crop-title" className="font-display text-[19px] font-extrabold leading-tight text-neutral-50">{title}</h2>
          <p className="mt-0.5 text-[13px] text-neutral-400">
            <span className="[@media(pointer:coarse)]:hidden">Drag to move. Scroll or use the slider to zoom.</span>
            <span className="hidden [@media(pointer:coarse)]:inline">Drag to move. Pinch or use the slider to zoom.</span>
          </p>
        </div>

        <div
          ref={stage}
          role="application"
          aria-label="Photo crop area. Arrow keys move the photo, plus and minus zoom."
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className={`relative aspect-square w-full touch-none select-none overflow-hidden rounded-2xl bg-neutral-950 ring-1 ring-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${moving ? "cursor-grabbing" : "cursor-grab"}`}
        >
          {src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={img}
              src={src}
              alt="Photo being cropped"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatural({ w: el.naturalWidth, h: el.naturalHeight });
              }}
              onError={() => setFailed(true)}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none origin-center"
              style={
                natural && k
                  ? { width: natural.w * k, height: natural.h * k, transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px))` }
                  : { opacity: 0 }
              }
            />
          )}
          {/* Darkens outside the circle (her round avatar); the full square is what's saved. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgb(0_0_0/0.55)] ring-2 ring-white/80" />
          <div aria-hidden="true" className={`pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 transition-opacity duration-200 ${moving ? "opacity-100" : "opacity-0"}`}>
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="border-[0.5px] border-white/25" />
            ))}
          </div>
          {!natural && !failed && <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-500">Loading photo...</div>}
        </div>

        <div className="mt-4 flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={!natural || view.zoom <= MIN_ZOOM}
            onClick={() => zoomTo(view.zoom / 1.25)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-40 sm:h-9 sm:w-9"
          >
            <Minus aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
          <input
            type="range"
            aria-label="Zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            disabled={!natural}
            onChange={(e) => zoomTo(clampZoom(Number(e.target.value)))}
            className="crop-zoom h-11 min-w-0 flex-1 cursor-pointer appearance-none bg-transparent"
            style={{ ["--fill" as string]: `${pct}%` }}
          />
          <button
            type="button"
            aria-label="Zoom in"
            disabled={!natural || view.zoom >= MAX_ZOOM}
            onClick={() => zoomTo(view.zoom * 1.25)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-40 sm:h-9 sm:w-9"
          >
            <Plus aria-hidden="true" className="h-[18px] w-[18px]" />
          </button>
          <button
            type="button"
            aria-label="Reset"
            title="Reset"
            disabled={!natural || (view.zoom === 1 && view.x === 0 && view.y === 0)}
            onClick={() => set({ zoom: 1, x: 0, y: 0 })}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white disabled:opacity-30 sm:h-9 sm:w-9"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        {failed && (
          <p role="alert" className="mt-2 text-xs text-red-400">
            This photo couldn&apos;t be cropped here. Try another JPEG, PNG or WebP.
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button type="button" variant="secondary" size="lg" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" size="lg" disabled={!natural || saving || failed} onClick={save}>
            {saving ? "Saving..." : "Use photo"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
