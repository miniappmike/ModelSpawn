import Link from "next/link";
import type { LandingFace } from "@/lib/marketplace/landing-faces";
import { cn } from "@/lib/utils";

/**
 * The landing page's second call to action: a dark pill inside a glowing pink-to-iris ring, led by the covers of the
 * newest models for sale (none when there are none or they can't be read).
 */
export function ViewModelsButton({ faces, className }: { faces: LandingFace[]; className?: string }) {
  return (
    <span
      className={cn(
        "group inline-flex rounded-full bg-[linear-gradient(90deg,var(--color-brand-300),var(--color-brand-500),var(--color-iris-500),var(--color-brand-300))] p-[2px] shadow-[0_10px_34px_-8px_rgb(232_38_94/0.8),0_0_50px_-12px_rgb(91_91_246/0.7)] transition-shadow duration-200 hover:shadow-[0_12px_40px_-8px_rgb(232_38_94/0.95),0_0_60px_-10px_rgb(91_91_246/0.85)]",
        className,
      )}
    >
      <Link
        href="/marketplace"
        className={cn(
          "inline-flex h-11 items-center gap-2.5 rounded-full bg-[#1c0610] pr-6 text-[15px] font-semibold text-white transition-colors duration-150 group-hover:bg-[#260814] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/20 active:scale-[0.98]",
          faces.length ? "pl-1.5" : "pl-6",
        )}
      >
        {faces.length > 0 && (
          <span aria-hidden="true" className="flex">
            {faces.map((f, i) => (
              // Signed storage links, so a plain img (next/image would need the storage host allowed).
              <img
                key={f.id}
                src={f.url}
                alt=""
                width={32}
                height={32}
                className={cn("relative h-8 w-8 rounded-full border-2 border-white object-cover object-[50%_20%]", i > 0 && "-ml-2.5")}
                style={{ zIndex: faces.length - i }}
              />
            ))}
          </span>
        )}
        View Models
      </Link>
    </span>
  );
}
