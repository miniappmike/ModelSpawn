import Link from "next/link";
import { linkFailed } from "@/components/marketplace/fresh-links";
import { PosterName } from "@/components/marketplace/poster-name";
import { listingPath, splitName } from "@/lib/marketplace/slug";
import type { MoreModel } from "@/lib/marketplace/more-models";
import { formatPrice } from "@/lib/marketplace/view";
import { cn } from "@/lib/utils";

const LINK = "text-sm font-semibold whitespace-nowrap text-brand-400 transition-colors hover:text-brand-300 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";

/**
 * Her cover, always lined up with the top of its frame: a photo taller than the frame loses its bottom and a wider one
 * its sides, never the top of her head.
 */
function Cover({ model, className }: { model: MoreModel; className?: string }) {
  if (!model.image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed storage link
    <img src={model.image} alt="" loading="lazy" onError={linkFailed} className={cn("absolute inset-0 h-full w-full object-cover object-top", className)} />
  );
}

/** "More Models" across the bottom of a listing page: big photo cards, a swipe row on phones. */
export function MoreModels({ models, total }: { models: MoreModel[]; /** Everyone for sale, for "View all 4 models". */ total: number }) {
  if (!models.length) return null;
  const all = `View all ${total} models`;
  const spare = 3 - models.length;
  return (
    <section aria-labelledby="more-models" className="mt-10 lg:mt-11">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="more-models" className="font-poster text-[2.5rem] leading-[0.95] tracking-wide text-white uppercase sm:text-[3.25rem]">
            More Models
          </h2>
          <p className="mt-1.5 text-[13px] text-neutral-400 sm:text-[15px]">Each one is sold once. Own two and put them in the same photo.</p>
        </div>
        <Link href="/marketplace" className={cn(LINK, "max-sm:hidden")}>
          {all} <span aria-hidden="true">→</span>
        </Link>
      </div>
      <ul className="no-scrollbar -mx-4 mt-5 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0">
        {models.map((m) => (
          <li key={m.id} className="w-[250px] shrink-0 snap-start sm:w-auto">
            <Link
              href={listingPath(m)}
              className="group relative block aspect-[3/4] overflow-hidden rounded-[1.6rem] bg-neutral-900 shadow-[0_30px_60px_-30px_#000] ring-1 ring-white/10 transition hover:ring-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white lg:aspect-[1/1.12]"
            >
              {/* It grows from the top edge, so the zoom can't cut her head off either. */}
              <Cover model={m} className="origin-top transition-transform duration-500 motion-safe:group-hover:scale-[1.03]" />
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/85 to-transparent" />
              {m.reason && (
                <span className="absolute top-3.5 left-3.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white ring-1 ring-white/20 backdrop-blur-sm">{m.reason}</span>
              )}
              <span className="absolute inset-x-0 bottom-0 block p-[18px] text-white [text-shadow:0_2px_8px_rgb(0_0_0/0.6)]">
                <span className="block font-poster text-[2.1rem] leading-[0.9] tracking-wide uppercase lg:text-[2.9rem]">
                  <PosterName name={m.name} />
                </span>
                <span className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] text-white/80">{m.tagline}</span>
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-[13px] font-bold backdrop-blur-sm">{formatPrice(m.priceCents)}</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
        {/* Fewer than three to show: one tile fills the rest of the row. */}
        {spare > 0 && (
          <li className={cn("max-sm:hidden", spare === 2 && "col-span-2")}>
            <Link
              href="/marketplace"
              className="flex h-full items-center justify-center rounded-[1.6rem] border border-dashed border-neutral-700 bg-neutral-900/60 p-6 text-center font-display text-lg font-bold text-neutral-200 transition-colors hover:border-brand-500/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
            >
              Browse the marketplace →
            </Link>
          </li>
        )}
      </ul>
      <p className="mt-4 text-center sm:hidden">
        <Link href="/marketplace" className={LINK}>
          {all} <span aria-hidden="true">→</span>
        </Link>
      </p>
    </section>
  );
}

/** On a sold model's page, right under the Sold button: who is still for sale. */
export function StillAvailable({ models, soldName }: { models: MoreModel[]; soldName: string }) {
  if (!models.length) return null;
  return (
    <section aria-labelledby="still-available" className="panel p-5">
      <h2 id="still-available" className="font-display text-base font-bold text-neutral-50">
        {splitName(soldName)[0]} has an owner. {models.length === 1 ? "This model is" : "These models are"} still available
      </h2>
      <ul className="mt-3.5 grid grid-cols-3 gap-2 sm:gap-3">
        {models.map((m) => (
          <li key={m.id} className="min-w-0">
            <Link href={listingPath(m)} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <span className="relative block aspect-[3/4] overflow-hidden rounded-2xl bg-neutral-900 ring-1 ring-white/10 transition group-hover:ring-white/30">
                <Cover model={m} />
              </span>
              <span className="mt-2 block truncate text-[13px] font-semibold text-neutral-50 sm:text-sm">{m.name}</span>
              <span className="block text-[13px] text-neutral-400">{formatPrice(m.priceCents)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3.5 text-center">
        <Link href="/marketplace" className={LINK}>
          View all available <span aria-hidden="true">→</span>
        </Link>
      </p>
    </section>
  );
}
