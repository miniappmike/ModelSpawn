import { cn } from "@/lib/utils";

/** The small "-40% vs. other model sites" tag beside her tagline (and its preview in the listing editor). */
export function DealTag({ percent, className }: { percent: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-lg border border-brand-500/50 bg-brand-500/[0.08] py-[3px] pl-[3px] pr-2.5 text-xs font-medium whitespace-nowrap text-neutral-300",
        className,
      )}
    >
      <span className="rounded-[5px] bg-brand-500 px-1.5 pt-[3px] pb-px font-poster text-[15px] leading-none tracking-wide text-white">-{percent}%</span>
      vs. other model sites
    </span>
  );
}
