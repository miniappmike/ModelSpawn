import { cn } from "@/lib/utils";

/**
 * The branded "Soon" pill for things that are shown but not live yet (invites today). Same shape as the "Soon" on
 * "Pay by card" in the Buy list, in the brand pink so it reads as planned, not broken.
 */
export function SoonBadge({ label = "Soon", className }: { label?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-gradient-to-r from-brand-500/25 to-iris-500/25 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-brand-300 ring-1 ring-brand-400/50",
        className,
      )}
    >
      <svg viewBox="0 0 12 12" aria-hidden="true" className="h-2.5 w-2.5 fill-current">
        <path d="M6 0l1.4 4.6L12 6 7.4 7.4 6 12 4.6 7.4 0 6l4.6-1.4z" />
      </svg>
      {label}
    </span>
  );
}
