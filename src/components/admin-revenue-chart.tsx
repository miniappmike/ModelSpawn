"use client";

import { useEffect, useRef, useState } from "react";
import { METHOD_COLOR, METHODS, PRODUCT_COLOR, PRODUCTS, type RevenueBucket } from "@/lib/admin-revenue";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const axis = (n: number) =>
  n >= 1000 ? `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 })}`;

/** A round number just above the biggest point, for the scale. */
function niceMax(n: number): number {
  if (n <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}

/** A smooth line through the points (Catmull-Rom as cubic Béziers), never dipping below the baseline. */
function smooth(pts: [number, number][], floor: number): string {
  if (pts.length === 1) return `M${pts[0][0] - 4},${pts[0][1]} L${pts[0][0] + 4},${pts[0][1]}`;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(floor, p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(floor, p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/**
 * Admin → Orders: one smooth line per product (and a dashed white line for all revenue) over a band for each day,
 * week or month. Hovering a band (desktop) shows a card with what sold and how it was paid; on phones a tap, or a
 * finger dragged sideways across the chart, picks a band and shows the same details under the chart (vertical
 * swipes still scroll the page). Arrow keys move between bands.
 */
export function RevenueChart({ buckets, unit }: { buckets: RevenueBucket[]; unit: "day" | "week" | "month" }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState(buckets.length - 1);
  // A finger (or pen, or a pressed mouse) dragged across the chart scrubs from band to band.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setPicked(buckets.length - 1), [buckets.length]);

  const n = buckets.length;
  const phone = width > 0 && width < 520;
  const H = phone ? 220 : 280;
  const axisW = phone ? 40 : 52;
  const pw = Math.max(0, width - axisW - 8);
  const top = niceMax(Math.max(...buckets.map((b) => b.total), 0) * 1.08);
  const y0 = 8;
  const base = H - 26;
  const ph = base - y0;
  const bw = n ? pw / n : 0;
  const cx = (i: number) => i * bw + bw / 2;
  const y = (v: number) => base - (v / top) * ph;
  const gap = Math.min(6, bw * 0.18);
  const active = hover ?? picked;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / (phone ? 64 : 72)))));
  const series = [
    { key: "total", color: "#fafafc", width: 2, dash: "5 5", value: (b: RevenueBucket) => b.total },
    ...PRODUCTS.map((p) => ({ key: p.id, color: PRODUCT_COLOR[p.id], width: phone ? 2.5 : 3, dash: undefined, value: (b: RevenueBucket) => b.products[p.id] })),
  ];
  const per = unit === "day" ? "day" : unit === "week" ? "week" : "month";

  /** The band under a pointer; with clamp, a pointer past either end counts as the first or last band. */
  const indexAt = (clientX: number, clamp = false) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || !bw) return null;
    const i = Math.floor((clientX - r.left) / bw);
    if (clamp && i >= n && clientX - r.left <= r.width) return n - 1;
    if (clamp) return Math.min(n - 1, Math.max(0, i));
    return i >= 0 && i < n ? i : null;
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        ref={box}
        className="relative touch-pan-y select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        style={{ height: H }}
        tabIndex={0}
        role="group"
        aria-label={`Revenue by product, one band a ${per}. Use the arrow keys to move between ${per}s.`}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          const i = indexAt(e.clientX);
          if (i === null) return;
          setPicked(i);
          if (e.pointerType !== "mouse") {
            // Keep getting moves while the finger slides sideways, even past the chart's edges.
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
          }
        }}
        onPointerMove={(e) => {
          const i = indexAt(e.clientX, true);
          if (e.pointerType === "mouse") setHover(i);
          else if (dragging && i !== null) setPicked(i);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setHover(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const i = Math.min(n - 1, Math.max(0, active + (e.key === "ArrowLeft" ? -1 : 1)));
          setPicked(i);
          setHover(i);
        }}
        onBlur={() => setHover(null)}
      >
        {width > 0 && n > 0 && (
          <svg width={width} height={H} aria-hidden="true" className="absolute inset-0 block">
            <defs>
              <linearGradient id="rev-band" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#8b7bff" stopOpacity="0.03" />
                <stop offset="1" stopColor="#8b7bff" stopOpacity="0.14" />
              </linearGradient>
              <linearGradient id="rev-hot" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#f7487a" stopOpacity="0.1" />
                <stop offset="1" stopColor="#f7487a" stopOpacity="0.5" />
              </linearGradient>
            </defs>
            {buckets.map((b, i) => (
              <rect key={b.start} x={i * bw + gap / 2} y={y0} width={Math.max(1, bw - gap)} height={ph} rx={3} fill={i === active ? "url(#rev-hot)" : "url(#rev-band)"} />
            ))}
            {[0, 1, 2, 3, 4].map((k) => {
              const ty = base - (k / 4) * ph;
              return (
                <g key={k}>
                  <line x1={0} x2={pw} y1={ty} y2={ty} stroke="#34343c" strokeDasharray="4 5" />
                  <text x={width} y={ty + 4} textAnchor="end" fontSize={phone ? 11 : 12} fill="#9a9aa6">
                    {axis((top * k) / 4)}
                  </text>
                </g>
              );
            })}
            <line x1={cx(active)} x2={cx(active)} y1={y0} y2={base} stroke="#ff7a9c" strokeDasharray="4 4" />
            {series.map((s) => (
              <path
                key={s.key}
                d={smooth(buckets.map((b, i) => [cx(i), y(s.value(b))]), base)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width}
                strokeDasharray={s.dash}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            <circle cx={cx(active)} cy={y(buckets[active]?.total ?? 0)} r={phone ? 8 : 10} fill="#fafafc" fillOpacity={0.18} />
            <circle cx={cx(active)} cy={y(buckets[active]?.total ?? 0)} r={phone ? 3.5 : 4.5} fill="#fafafc" />
            {buckets.map((b, i) =>
              i === active || (i % every === 0 && Math.abs(i - active) * bw >= (phone ? 44 : 56)) ? (
                <text
                  key={b.start}
                  x={Math.min(Math.max(cx(i), 22), pw - 22)}
                  y={H - 6}
                  textAnchor="middle"
                  fontSize={phone ? 11 : 12}
                  fontWeight={i === active ? 700 : 400}
                  fill={i === active ? "#fafafc" : "#9a9aa6"}
                >
                  {b.label}
                </text>
              ) : null,
            )}
          </svg>
        )}
        {phone && dragging && buckets[picked] && (
          <div
            className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-xs font-semibold tabular-nums text-neutral-50 shadow-lg"
            style={{ left: Math.min(Math.max(cx(picked), 60), pw - 60) }}
          >
            {unit === "week" ? `Week of ${buckets[picked].label}` : buckets[picked].label} · {money(buckets[picked].total)}
          </div>
        )}
        {hover !== null && buckets[hover] && !phone && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-60 rounded-xl border border-neutral-700 bg-neutral-800/95 p-3 shadow-[0_12px_30px_-12px_rgba(0,0,0,0.8)] backdrop-blur"
            style={cx(hover) > pw / 2 ? { left: cx(hover) - 18, transform: "translateX(-100%)" } : { left: cx(hover) + 18 }}
          >
            <Details b={buckets[hover]} unit={unit} />
          </div>
        )}
      </div>
      {phone && buckets[picked] && (
        <div className="rounded-xl border border-neutral-700 bg-neutral-800/70 p-3" aria-live="polite">
          <Details b={buckets[picked]} unit={unit} />
        </div>
      )}
    </div>
  );
}

/** What one band holds: the total, each product, and how it was paid. */
function Details({ b, unit }: { b: RevenueBucket; unit: "day" | "week" | "month" }) {
  const title = unit === "week" ? `Week of ${b.label}` : b.label;
  return (
    <div className="flex flex-col gap-1.5 text-[13px] text-neutral-200">
      <div className="flex items-baseline justify-between gap-2 text-xs text-neutral-400">
        <span>{title}</span>
        <span>
          {b.orders} {b.orders === 1 ? "order" : "orders"}
        </span>
      </div>
      <p className="text-lg font-bold tabular-nums text-neutral-50">{money(b.total)}</p>
      {PRODUCTS.map((p) => (
        <div key={p.id} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PRODUCT_COLOR[p.id] }} />
          <span className="flex-1">{p.label}</span>
          <span className="font-semibold tabular-nums">{money(b.products[p.id])}</span>
        </div>
      ))}
      <p className="mt-1 border-t border-neutral-700 pt-2 text-xs text-neutral-400">Paid with</p>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-neutral-700">
        {METHODS.map((m) => (b.total > 0 && b.methods[m.id] > 0 ? <span key={m.id} style={{ width: `${(b.methods[m.id] / b.total) * 100}%`, background: METHOD_COLOR[m.id] }} /> : null))}
      </div>
      {METHODS.map((m) => (
        <div key={m.id} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: METHOD_COLOR[m.id] }} />
          <span className="flex-1">
            {m.label}{" "}
            <span className="text-neutral-400">{b.total > 0 ? `${Math.round((b.methods[m.id] / b.total) * 100)}%` : "0%"}</span>
            {m.id === "telegram" && b.stars > 0 && <span className="text-neutral-500"> · ⭐ {b.stars.toLocaleString()}</span>}
          </span>
          <span className="font-semibold tabular-nums">{money(b.methods[m.id])}</span>
        </div>
      ))}
    </div>
  );
}
