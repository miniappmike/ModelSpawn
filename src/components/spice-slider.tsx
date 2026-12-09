"use client";

import { MAX_SPICE, SPICE_LEVELS, type SpiceLevel } from "@/lib/variants-meta";

/** Width of the pepper thumb in px; the native range's (invisible) thumb is the same size so drags line up. */
const THUMB = 28;

/**
 * The spice slider: 1 Normal to 4 Spicy. A native range input (keyboard, touch and screen readers work as usual) sits
 * invisibly over a drawn track whose fill is the brand colour, with a red pepper as the handle.
 */
export function SpiceSlider({ id, value, onChange }: { id?: string; value: SpiceLevel; onChange: (v: SpiceLevel) => void }) {
  const f = (value - 1) / (MAX_SPICE - 1);
  // Where the thumb's centre sits along the track: the native thumb travels the width minus its own size.
  const at = `calc(${f} * (100% - ${THUMB}px) + ${THUMB / 2}px)`;
  const label = SPICE_LEVELS.find((s) => s.level === value)!.label;
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-10 rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500/60">
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-neutral-800 ring-1 ring-inset ring-neutral-700/80" />
        <div
          className="absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-gradient-to-r from-brand-600 to-brand-400 shadow-[0_0_14px_-2px_rgb(232_38_94/0.7)] transition-[width] duration-150"
          style={{ width: at }}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 select-none text-[26px] leading-none drop-shadow-[0_2px_4px_rgb(0_0_0/0.6)] transition-[left] duration-150"
          style={{ left: at }}
        >
          🌶️
        </span>
        <input
          id={id}
          type="range"
          min={1}
          max={MAX_SPICE}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value) as SpiceLevel)}
          aria-valuetext={`${value} of ${MAX_SPICE}, ${label}`}
          className="spice-range absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="relative h-4 text-[11px] text-neutral-500" style={{ marginInline: THUMB / 2 }}>
        {SPICE_LEVELS.map((s) => (
          <button
            key={s.level}
            type="button"
            tabIndex={-1}
            onClick={() => onChange(s.level)}
            className={`absolute whitespace-nowrap ${s.level === value ? "font-semibold text-brand-300" : "hover:text-neutral-300"}`}
            // The end labels line up with the track's ends instead of hanging past them.
            style={{
              left: `${((s.level - 1) / (MAX_SPICE - 1)) * 100}%`,
              transform: s.level === 1 ? `translateX(-${THUMB / 2}px)` : s.level === MAX_SPICE ? `translateX(calc(-100% + ${THUMB / 2}px))` : "translateX(-50%)",
            }}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
