import { cn } from "@/lib/utils";

/** Purple "Beta" tag beside someone on the Beta Tester plan (Admin). */
export function BetaBadge({ className }: { className?: string }) {
  return (
    <span title="Beta Tester plan: unlimited characters" className={cn("rounded-full bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-200 ring-1 ring-purple-400/60", className)}>
      Beta
    </span>
  );
}
