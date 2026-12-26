import Link from "next/link";
import { LOOK_CATEGORIES, swatchFor, type Looks } from "@/lib/marketplace/looks";
import { marketQuery } from "@/lib/marketplace/view";
import { cn } from "@/lib/utils";

const Swatch = ({ value }: { value: string }) => (
  <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full ring-1 ring-white/35" style={{ background: swatchFor(value) }} />
);

export const hasLooks = (looks: Looks) => LOOK_CATEGORIES.some((c) => looks[c.key]);

const PRESS = "transition hover:bg-neutral-800 hover:ring-brand-500/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";

/** Her hair, skin and eyes, each opening the marketplace filtered to that look: `stack` sits beside her poster name, `row` spans the column under her bio. */
export function LookFacts({ looks, layout, className }: { looks: Looks; layout: "stack" | "row"; className?: string }) {
  const facts = LOOK_CATEGORIES.flatMap((c) => (looks[c.key] ? [{ label: c.short, value: looks[c.key]!, href: `/marketplace${marketQuery({ filter: { looks: { [c.key]: [looks[c.key]!.toLowerCase()] }, q: "" } })}`, name: `See all models with ${looks[c.key]} ${c.noun}` }] : []));
  if (!facts.length) return null;
  if (layout === "stack")
    return (
      <ul aria-label="Her looks" className={cn("grid w-[150px] shrink-0 gap-2", className)}>
        {facts.map((f) => (
          <li key={f.label}>
            <Link href={f.href} aria-label={f.name} className={cn(PRESS, "flex items-center gap-2.5 rounded-[14px] bg-neutral-900 px-3.5 py-2.5 text-sm leading-tight text-neutral-400 ring-1 ring-neutral-800 ring-inset")}>
              <Swatch value={f.value} />
              <span className="min-w-0 break-words">
                {f.label} <b className="font-semibold text-neutral-50">{f.value}</b>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  return (
    <ul aria-label="Her looks" className={cn("flex gap-2 sm:gap-3", className)}>
      {facts.map((f) => (
        <li key={f.label} className="flex min-w-min flex-auto">
          <Link href={f.href} aria-label={f.name} className={cn(PRESS, "flex flex-1 items-center gap-2 rounded-2xl bg-neutral-900 px-3 py-[11px] ring-1 ring-neutral-800 ring-inset sm:gap-3 sm:px-4 sm:py-[13px]")}>
            <Swatch value={f.value} />
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">{f.label}</span>
              <span className="block text-[15px] leading-tight font-semibold text-neutral-50">{f.value}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
