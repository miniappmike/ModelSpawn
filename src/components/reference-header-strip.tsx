"use client";

import { useState } from "react";
import { viewImage } from "@/lib/panel-events";
import { useReferenceOrder } from "@/components/reference-order";

/**
 * Her page's header strip: her reference photos (the first is her cover), which open full screen on a click and can be
 * dragged into a new order (saved at once; the dashboard picture and the Characters card follow). Touch screens get
 * move buttons instead. `tail` follows the photos (the Vibes tile and empty spots).
 */
export function ReferenceHeaderStrip({ characterId, name, photos, tail }: { characterId: string; name: string; photos: { path: string; url: string }[]; tail?: React.ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const order = useReferenceOrder(characterId, photos, (p) => p.path, setError);
  const list = order.list.map((p, i) => ({ ...p, label: i === 0 ? "Cover" : `Reference ${i + 1}` }));
  const gallery = list.map((p) => ({ url: p.url, title: `${name}: ${p.label}` }));
  return (
    <>
      <ul
        className="-mb-4 -mt-1 flex snap-x gap-3 overflow-x-auto pb-6 pt-3.5 [scrollbar-width:thin] max-sm:grid max-sm:grid-cols-3 max-sm:overflow-visible"
        aria-label={`${name}'s images, scroll sideways`}
      >
        {list.map((g, i) => (
          <li
            key={g.path}
            {...order.dragProps(g.path)}
            className={`group relative w-36 shrink-0 snap-start overflow-hidden rounded-2xl ring-1 ring-white/10 transition max-sm:w-auto sm:w-44 ${list.length > 1 ? "cursor-grab active:cursor-grabbing" : ""} ${order.dragging === g.path ? "opacity-40" : ""} ${order.over === g.path && order.dragging !== g.path ? "ring-2 ring-white/70" : ""}`}
          >
            {/* Opens the full-screen viewer; the arrow keys step through her other reference photos. */}
            <button type="button" aria-label={`View ${g.label} full size`} onClick={() => viewImage({ ...gallery[i], gallery })} className="block w-full cursor-zoom-in text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.url} alt={g.label} draggable={false} className="aspect-[3/4] w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-6 text-xs font-semibold text-white">{g.label}</span>
            </button>
            {/* Touch screens can't drag: move buttons instead (hidden for a mouse). */}
            {i > 0 && (
              <button type="button" aria-label={`Move ${g.label} earlier`} onClick={() => void order.move(g.path, list[i - 1].path)} className="absolute left-1.5 top-1.5 hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white ring-1 ring-white/20 [@media(pointer:coarse)]:flex">‹</button>
            )}
            {i < list.length - 1 && (
              <button type="button" aria-label={`Move ${g.label} later`} onClick={() => void order.move(g.path, list[i + 1].path)} className="absolute right-1.5 top-1.5 hidden h-8 w-8 items-center justify-center rounded-full bg-black/70 text-lg leading-none text-white ring-1 ring-white/20 [@media(pointer:coarse)]:flex">›</button>
            )}
          </li>
        ))}
        {tail}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>
      )}
    </>
  );
}
