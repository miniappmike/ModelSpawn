import Link from "next/link";
import type { DraftCard } from "@/lib/marketplace/admin-data";
import { DraftDeleteButton } from "@/components/marketplace/draft-delete-button";
import { formatPrice, savedAgo } from "@/lib/marketplace/view";

/**
 * Admins only: listings that aren't on show yet, and live ones with saved edits not published. Same cards as the grid,
 * with a full-width strip under the photo saying it's a draft and when it was saved. Each opens her listing editor.
 */
export function DraftGrid({ drafts }: { drafts: DraftCard[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 min-[1440px]:grid-cols-5!">
      {drafts.map((d, i) => (
        <li key={d.id} className="animate-fade-up min-w-0" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
          <Link href={d.editHref} aria-label={`Edit ${d.name}`} className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
            <article className="relative aspect-[3/5.2] overflow-hidden rounded-t-2xl border border-b-0 border-white/10 bg-neutral-900 transition-colors group-hover:border-white/25">
              {d.cover ? (
                // eslint-disable-next-line @next/next/no-img-element -- signed storage link
                <img src={d.cover} alt="" loading={i < 5 ? "eager" : "lazy"} draggable={false} className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-neutral-500">No preview picture yet</span>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/90 via-black/55 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
                <h2 className="min-w-0 font-display text-base leading-tight font-bold text-white [text-wrap:balance] sm:text-lg">
                  <span className="line-clamp-2 break-words">{d.name}</span>
                </h2>
                <span className="shrink-0 rounded-full bg-brand-600 px-2.5 py-1 text-xs font-bold text-white shadow-md">{formatPrice(d.priceCents)}</span>
              </div>
            </article>
            <div className="flex items-center justify-between gap-2 rounded-b-2xl border border-white/10 bg-neutral-900 px-3 py-2.5 transition-colors group-hover:border-white/25">
              {/* The label never shrinks (it used to show as "D…" on phones); the saved time gives way instead. */}
              <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-neutral-100">
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                {d.kind === "draft" ? "Draft" : "Edits"}
              </span>
              {d.savedAt && (
                <span className="min-w-0 truncate text-right text-xs text-neutral-500">
                  <span className="max-sm:hidden">Saved </span>
                  {savedAgo(d.savedAt)}
                </span>
              )}
            </div>
          </Link>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            <Link href={d.editHref} className="inline-flex h-8 items-center rounded-full border border-neutral-800 px-3 text-xs font-semibold text-neutral-200 hover:border-neutral-600">
              Edit draft
            </Link>
            <DraftDeleteButton id={d.id} name={d.name} kind={d.kind} />
          </div>
        </li>
      ))}
    </ul>
  );
}
