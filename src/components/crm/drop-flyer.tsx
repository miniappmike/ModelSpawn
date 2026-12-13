"use client";

import { useEffect, useRef, useState } from "react";
import { BADGE, dragFrame, FLYER, nameSize, PHOTO, priceLabel, type Frame } from "@/lib/crm/flyer";
import { cn } from "@/lib/utils";
import { flyerBlack, flyerInter, flyerScript } from "./fonts";

/**
 * The New Drop flyer, drawn live in the page (the emailed picture is drawn the same way on the server). Pass onFrame to
 * let her photo be dragged into place.
 */
export function DropFlyer({
  name,
  priceCents,
  photoUrl,
  frame,
  onFrame,
  className,
}: {
  name: string;
  priceCents: number;
  photoUrl: string | null;
  frame: Frame;
  onFrame?: (f: Frame) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; frame: Frame } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / FLYER.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const img = useRef<HTMLImageElement>(null);
  // The photo can finish loading before the page is interactive, when onLoad never fires; read its size here too.
  useEffect(() => {
    const el = img.current;
    setNatural(el?.complete && el.naturalWidth ? { w: el.naturalWidth, h: el.naturalHeight } : null);
  }, [photoUrl]);

  const size = nameSize(name);
  const pos = `${frame.x * 100}% ${frame.y * 100}%`;

  return (
    <div ref={box} className={cn("relative w-full overflow-hidden rounded-xl bg-[#1b1b1b] select-none", className)} style={{ aspectRatio: `${FLYER.width} / ${FLYER.height}` }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: FLYER.width, height: FLYER.height, transform: `scale(${scale})` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/email/flyer-base.png" alt="" width={FLYER.width} height={FLYER.height} className="absolute inset-0" draggable={false} />
        <div
          className={cn("absolute overflow-hidden bg-neutral-800", onFrame && photoUrl && "cursor-grab active:cursor-grabbing")}
          style={{ left: PHOTO.left, top: PHOTO.top, width: PHOTO.width, height: PHOTO.height, borderBottomLeftRadius: PHOTO.cornerRadius, boxShadow: "0 20px 50px rgb(0 0 0 / .5)", touchAction: onFrame ? "none" : undefined }}
          onPointerDown={(e) => {
            if (!onFrame || !natural) return;
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, frame };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || !onFrame || !natural) return;
            onFrame(dragFrame(d.frame, (e.clientX - d.x) / scale, (e.clientY - d.y) / scale, natural.w, natural.h));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={img}
              src={photoUrl}
              alt=""
              draggable={false}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="pointer-events-none size-full object-cover"
              style={{ objectPosition: pos, transform: `scale(${frame.zoom})`, transformOrigin: pos }}
            />
          ) : (
            <div className="flex size-full items-center justify-center text-lg text-neutral-500">Pick a photo</div>
          )}
        </div>
        <div
          className={cn(flyerScript.className, "absolute whitespace-nowrap text-white")}
          style={{ left: 160, top: 56 + (84 - size) / 2, fontSize: size, lineHeight: 1, transform: "rotate(-7deg)", transformOrigin: "left center", textShadow: "0 4px 20px rgb(0 0 0 / .4)" }}
        >
          {name}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/email/flyer-badge.png" alt="1/1 One of One" width={BADGE.size} height={BADGE.size} className="pointer-events-none absolute" style={{ left: BADGE.left, top: BADGE.top }} draggable={false} />
        <div className="absolute flex items-center justify-between" style={{ left: 160, right: 24, top: 780 }}>
          <div>
            <div className={flyerInter.className} style={{ fontWeight: 600, fontSize: 12, letterSpacing: "0.2em", color: "#9a9a9a" }}>
              JUST LISTED
            </div>
            <div className={flyerBlack.className} style={{ fontSize: 50, lineHeight: 1, color: "#ff2d7a" }}>
              {priceLabel(priceCents)}
            </div>
          </div>
          <div className={flyerInter.className} style={{ background: "#fff", color: "#111", fontWeight: 800, fontSize: 14, padding: "16px 20px", borderRadius: 12 }}>
            VIEW IN MARKETPLACE →
          </div>
        </div>
      </div>
    </div>
  );
}
