"use client";

import { useId, useState } from "react";
import { segItem, segTrack } from "@/components/ui/segmented";
import { BUTT_SHAPES, TUNE_MAX, tuneSentences, tuneWords, type BodyTune, type TunePart } from "@/lib/body-tune";

/** Width of the thumb in px; the native range's (invisible) thumb travels the track minus its own size. */
const THUMB = 22;
const STOPS = Array.from({ length: TUNE_MAX * 2 + 1 }, (_, i) => i - TUNE_MAX);
const PARTS: { id: TunePart; label: string; low: string; high: string }[] = [
  { id: "bust", label: "Bust size", low: "Smaller", high: "Fuller" },
  { id: "waist", label: "Waist", low: "Slimmer", high: "Wider" },
  { id: "butt", label: "Butt size", low: "Smaller", high: "Fuller" },
];
const at = (v: number) => `calc(${(v + TUNE_MAX) / (TUNE_MAX * 2)} * (100% - ${THUMB}px) + ${THUMB / 2}px)`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A native range over a drawn track. It rests in the middle (same as the photo) and the pink fill grows from there. */
function TuneSlider({ id, value, text, onChange }: { id: string; value: number; text: string; onChange: (v: number) => void }) {
  return (
    <div className="relative h-10 rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500/60">
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-neutral-800 ring-1 ring-inset ring-neutral-700/80" />
      <div
        className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-brand-600 to-brand-400"
        style={{ left: at(Math.min(0, value)), width: `calc(${Math.abs(value) / (TUNE_MAX * 2)} * (100% - ${THUMB}px))` }}
      />
      {STOPS.map((s) => (
        <span
          key={s}
          aria-hidden
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${s === 0 ? "h-3.5 w-0.5 bg-neutral-400" : "size-1 bg-neutral-500"}`}
          style={{ left: at(s) }}
        />
      ))}
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 size-[22px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_4px_rgb(232_38_94/0.35),0_2px_6px_rgb(0_0_0/0.5)] motion-safe:transition-[left] motion-safe:duration-150"
        style={{ left: at(value) }}
      />
      <input
        id={id}
        type="range"
        min={-TUNE_MAX}
        max={TUNE_MAX}
        step={1}
        value={value}
        aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}

/** "Fine-tune her body (optional)": folded until opened. Folded with changes on, it names them, so they aren't forgotten. */
export function BodyTunePanel({ value, photos, onChange }: { value: BodyTune; /** The body photos' tags, as the prompt names them. */ photos: string; onChange: (v: BodyTune) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const shape = BUTT_SHAPES.find((s) => s.id === value.shape) ?? BUTT_SHAPES[0];
  const added = tuneSentences(value, photos);
  const summary = [
    ...PARTS.flatMap((p) => (value[p.id] ? [`${p.label.replace(" size", "")} ${tuneWords(p.id, value[p.id])}`] : [])),
    ...(shape.words ? [`${shape.label} butt shape`] : []),
  ].join(", ");

  return (
    <div className="rounded-2xl border border-neutral-800 bg-neutral-900/50">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
      >
        <span className="min-w-0">
          <span className="block text-sm font-medium">Fine-tune her body <span className="font-normal text-neutral-400">(optional)</span></span>
          {!open && summary ? (
            <span className="block text-xs font-medium text-brand-300">{summary}</span>
          ) : (
            <span className="block text-xs text-neutral-500">Bust, waist, butt size and butt shape. Leave it as is to match your photos.</span>
          )}
        </span>
        <svg aria-hidden viewBox="0 0 20 20" className={`size-5 shrink-0 text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div id={`${id}-panel`} className="flex flex-col gap-4 border-t border-neutral-800 p-4">
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            {PARTS.map((p) => {
              const v = value[p.id] ?? 0;
              const text = cap(tuneWords(p.id, v)) || "Same as photo";
              return (
                <div key={p.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <label htmlFor={`${id}-${p.id}`} className="font-medium">{p.label}</label>
                    <span className={`text-xs ${v ? "font-semibold text-brand-300" : "text-neutral-500"}`}>{text}</span>
                  </div>
                  <TuneSlider id={`${id}-${p.id}`} value={v} text={text} onChange={(n) => onChange({ ...value, [p.id]: n || undefined })} />
                  <div className="flex justify-between text-[11px] text-neutral-500"><span>{p.low}</span><span>{p.high}</span></div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Butt shape</span>
            <div role="radiogroup" aria-label="Butt shape" className={`${segTrack} max-sm:grid! max-sm:grid-cols-3`}>
              {BUTT_SHAPES.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={shape.id === s.id} onClick={() => onChange({ ...value, shape: s.id === "photo" ? undefined : s.id })} className={segItem(shape.id === s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          <p className="rounded-xl border border-neutral-800 bg-neutral-950/60 px-3 py-2.5 text-xs leading-relaxed text-neutral-400">
            <span className="font-semibold text-neutral-200">Added to the prompt: </span>
            {added.length ? added.join(" ") : "nothing, her body stays the same as your photos."}
          </p>
          {added.length > 0 && (
            <button type="button" onClick={() => onChange({})} className="w-fit text-xs font-semibold text-brand-300 hover:text-brand-200">Reset</button>
          )}
        </div>
      )}
    </div>
  );
}
