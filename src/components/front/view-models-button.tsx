import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { LandingFace } from "@/lib/marketplace/landing-faces";
import { cn } from "@/lib/utils";

/** A row of big overlapping round faces (the covers of the newest models for sale) that sits on the View Models button. Opens the Marketplace. */
export function ModelFaces({ faces, className }: { faces: LandingFace[]; className?: string }) {
  if (!faces.length) return null;
  return (
    <Link href="/marketplace" aria-label="View models for sale" className={cn("flex rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/20", className)}>
      {faces.map((f, i) => (
        // Signed storage links, so a plain img (next/image would need the storage host allowed).
        <img
          key={f.id}
          src={f.url}
          alt=""
          width={56}
          height={56}
          className={cn(
            "relative h-14 w-14 rounded-full border-[2.5px] border-white object-cover object-[50%_25%] shadow-[0_4px_12px_rgb(0_0_0/0.4)]",
            i > 0 && "-ml-3.5",
          )}
          style={{ zIndex: faces.length - i }}
        />
      ))}
    </Link>
  );
}

/** The landing page's second call to action, the same height as Join Now: a dark pill inside a glowing pink-to-iris ring. */
export function ViewModelsButton({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "group inline-flex rounded-full bg-[linear-gradient(90deg,var(--color-brand-300),var(--color-brand-500),var(--color-iris-500),var(--color-brand-300))] p-[2px] shadow-[0_10px_34px_-8px_rgb(232_38_94/0.8),0_0_50px_-12px_rgb(91_91_246/0.7)] transition-shadow duration-200 hover:shadow-[0_12px_40px_-8px_rgb(232_38_94/0.95),0_0_60px_-10px_rgb(91_91_246/0.85)]",
        className,
      )}
    >
      <Link
        href="/marketplace"
        className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#1c0610] px-6 text-[15px] font-semibold text-white transition-colors duration-150 group-hover:bg-[#260814] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/20 active:scale-[0.98]"
      >
        View Models
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </span>
  );
}
