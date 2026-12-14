"use client";

import Link from "next/link";
import { PosterName } from "@/components/marketplace/poster-name";
import { ViewTransition, useEffect, useState } from "react";
import { BackIcon } from "@/components/icons";
import { AdminListingControls } from "@/components/admin-listing-controls";
import { Bio } from "@/components/marketplace/bio";
import { DealTag } from "@/components/marketplace/deal-tag";
import { ListingSlideshow } from "@/components/marketplace/listing-slideshow";
import { PersonaActions } from "@/components/marketplace/persona-actions";
import { StatCards, type Stat } from "@/components/marketplace/stat-cards";
import { liveStats, recordView, type LiveStats } from "@/lib/marketplace/view-actions";
import { daysSince, type ListingStat, type PublicListing } from "@/lib/marketplace/view";
import { dealPercent } from "@/lib/marketplace/listing-input";

/** What the buyer gets. The reference photos line gives the real number when it's known ("10 Reference Photos"). */
function youGet(references: number): string[] {
  return [
    "Full-size face and body sheets",
    references > 0 ? `${references} Reference ${references === 1 ? "Photo" : "Photos"}` : "Her reference photos",
    "Her full written profile",
    "Yours alone: she's never sold again",
  ];
}

/** The persona page: hero pictures, poster name, actions, bio, rolling stat cards and what you get. Plain props only. */
export function PersonaDetail({
  listing,
  likes,
  stat,
  isAdmin,
  editHref = null,
  signedIn,
  backHref = "/marketplace",
}: {
  listing: PublicListing;
  likes: { likes: number; liked: boolean };
  isAdmin: boolean;
  /** Admins: her listing editor on her character page. */
  editHref?: string | null;
  signedIn: boolean;
  /** Views, likes and Virality Rank for the stat cards. */
  stat: ListingStat;
  /** The browse page the back arrow returns to (with its tab, sort and view). */
  backHref?: string;
}) {
  // Her numbers on the stat cards stay live: this visit's view, the visitor's own heart at once, and everyone else's
  // views and hearts every 15 seconds while the page is on screen.
  const [live, setLive] = useState<LiveStats>({ views: stat.views, likes: likes.likes, rank: stat.rank, liked: likes.liked });
  useEffect(() => {
    let gone = false;
    const take = (s: LiveStats | null) => {
      if (s && !gone) setLive(s);
    };
    // Count this visit once the page is open (at most 5 per person; errors are ignored).
    void recordView(listing.id).then(take, () => {});
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void liveStats(listing.id).then(take, () => {});
    }, 15_000);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, [listing.id]);

  const sold = listing.state === "sold";
  // The thumbnails under her picture and the slideshow follow each other.
  const [slide, setSlide] = useState(0);
  const [jump, setJump] = useState<{ index: number; n: number } | undefined>();
  const refs = listing.references ?? { total: 0, shown: 0 };
  const locked = Math.max(0, refs.total - refs.shown);
  const deal = sold ? null : dealPercent(listing.priceCents, listing.compareCents);
  const age = daysSince(listing.publishedAt);
  const stats: Stat[] = [
    // Virality Rank: 1 = the most viewed and liked persona still for sale. Sold personas have no rank.
    sold ? { label: "Rank", value: "Sold" } : live.rank === null ? { label: "Rank", value: "-", caption: "by views + likes" } : { label: "Rank", value: live.rank, prefix: "#", caption: "by views + likes" },
    { label: "Views", value: live.views, unit: live.views === 1 ? "view" : "views", caption: "times her page was opened" },
    // Same number as the heart beside the Buy button, moving with it.
    { label: "Likes", value: live.likes, unit: live.likes === 1 ? "like" : "likes" },
    age === null ? { label: "Listed", value: "New" } : age === 0 ? { label: "Listed", value: "Today" } : { label: "Listed", value: age, unit: age === 1 ? "day ago" : "days ago" },
  ];

  return (
    <div className="animate-fade-in">
      <Link
        href={backHref}
        aria-label="Back to the marketplace"
        className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900/90 text-neutral-100 shadow-lg transition-all hover:border-neutral-500 hover:bg-neutral-800 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 max-sm:hidden"
      >
        <BackIcon />
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        {/* Hero pictures floating over a faint orbit ring. */}
        <div className="relative overflow-x-clip lg:sticky lg:top-28 lg:self-start">
          <Link
            href={backHref}
            aria-label="Back to the marketplace"
            className="absolute top-2 left-0 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900/90 text-neutral-100 shadow-lg backdrop-blur transition-all active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 sm:hidden"
          >
            <BackIcon />
          </Link>
          <div className="relative mx-auto w-full max-w-[22rem] pt-2 pb-10 sm:max-w-[26rem] lg:max-w-[30rem]">
            <svg viewBox="0 0 400 520" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full scale-[1.22] overflow-visible">
              <ellipse cx="200" cy="270" rx="215" ry="105" fill="none" stroke="white" strokeOpacity="0.1" strokeWidth="1.5" strokeDasharray="2 7" strokeLinecap="round" transform="rotate(-14 200 270)" />
              <ellipse cx="200" cy="270" rx="178" ry="84" fill="none" stroke="rgb(232 38 94)" strokeOpacity="0.22" strokeWidth="1" transform="rotate(-14 200 270)" />
            </svg>
            <ViewTransition name={`persona-img-${listing.id}`} share="persona-morph" default="none">
              <div className={`relative aspect-[3/4.2] overflow-hidden rounded-[2rem] shadow-[0_40px_70px_-20px_rgb(0_0_0/0.95)] ring-1 ring-white/10 ${sold ? "saturate-[0.6]" : ""}`}>
                <ListingSlideshow images={listing.images} video={listing.video} name={listing.name} variant="hero" eager jumpTo={jump} onIndexChange={setSlide} />
              </div>
            </ViewTransition>
          </div>
          <Thumbnails
            listing={listing}
            slide={slide}
            locked={locked}
            onPick={(index) => setJump((j) => ({ index, n: (j?.n ?? 0) + 1 }))}
          />
        </div>

        <div className="min-w-0 space-y-6 lg:pt-6">
          <div className="text-center lg:text-left">
            <ViewTransition name={`persona-name-${listing.id}`} share="persona-morph" default="none">
              <h1 className="font-poster text-[4.6rem] leading-[0.85] tracking-wide text-white uppercase [text-wrap:balance] sm:text-[6rem] lg:text-[7.5rem]">
                <PosterName name={listing.name} />
              </h1>
            </ViewTransition>
            {(listing.tagline || deal !== null) && (
              <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-base text-neutral-300 lg:justify-start">
                {listing.tagline && <span>{listing.tagline}</span>}
                {deal !== null && <DealTag percent={deal} />}
              </p>
            )}
            {listing.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start" aria-label="Tags">
                {listing.tags.map((t) => (
                  <li key={t} className="rounded-full border border-neutral-700 bg-neutral-900 px-3.5 py-1.5 text-[13px] font-medium text-neutral-200">
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <PersonaActions
            listing={listing}
            signedIn={signedIn}
            likes={{ likes: live.likes, liked: live.liked }}
            isAdmin={isAdmin}
            onLikeChange={(l) => setLive((s) => ({ ...s, ...l }))}
          />

          {listing.bio && <Bio text={listing.bio} />}

          <StatCards stats={stats} />

          <section className="panel p-5" aria-labelledby="you-get">
            <h2 id="you-get" className="font-display text-base font-bold text-neutral-50">
              What you get
            </h2>
            <ul className="mt-3 space-y-2.5 text-sm text-neutral-300">
              {youGet(refs.total).map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 fill-none stroke-brand-400" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                  </svg>
                  {t}
                </li>
              ))}
            </ul>
          </section>

          {isAdmin && (
            <section className="panel p-5" aria-label="Admin controls">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Admin</p>
                {editHref && (
                  <Link href={editHref} className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm font-semibold text-neutral-100 transition-colors hover:border-neutral-500 hover:bg-neutral-800">
                    Edit listing
                  </Link>
                )}
              </div>
              <AdminListingControls listingId={listing.id} status={listing.status} priceCents={listing.priceCents} holdActive={listing.holdActive} name={listing.name} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A row of small pictures under her big one: the video (when she has one), each picture shown, and a locked "+N" tile
 * for the reference photos only the buyer gets. Tapping one shows it above. Nothing private is sent: the locked tile is
 * just a number.
 */
function Thumbnails({ listing, slide, locked, onPick }: { listing: PublicListing; slide: number; locked: number; onPick: (index: number) => void }) {
  const hasVideo = !!listing.video;
  const items = [...(hasVideo ? [{ id: "video", url: listing.images[0]?.url ?? "", video: true }] : []), ...listing.images.map((i) => ({ ...i, video: false }))];
  if (items.length < 2 && !locked) return null;
  return (
    <div className="relative z-10 mx-auto -mt-3 w-full max-w-[26rem] lg:max-w-[30rem]">
      <ul className="flex justify-center gap-1.5 sm:gap-2" aria-label={`${listing.name}'s pictures`}>
        {items.map((it, i) => (
          <li key={it.id} className="min-w-0 max-w-14 flex-1">
            <button
              type="button"
              onClick={() => onPick(i)}
              aria-label={it.video ? "Show the preview video" : `Show photo ${hasVideo ? i : i + 1}`}
              aria-current={i === slide}
              className={`relative block aspect-[3/4] w-full overflow-hidden rounded-[10px] ring-1 ring-white/10 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${i === slide ? "outline-2 outline-offset-2 outline-brand-500" : "opacity-60 hover:opacity-100"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {it.url && <img src={it.url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />}
              {it.video && (
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60">
                    <svg viewBox="0 0 20 20" aria-hidden="true" className="ml-0.5 h-2.5 w-2.5 fill-white">
                      <path d="M6 4l11 6-11 6z" />
                    </svg>
                  </span>
                </span>
              )}
            </button>
          </li>
        ))}
        {locked > 0 && (
          <li className="min-w-0 max-w-14 flex-1">
            <span
              className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-0.5 rounded-[10px] border border-dashed border-brand-500/60 bg-[repeating-linear-gradient(135deg,#1d1d23_0_6px,#17171c_6px_12px)] text-xs font-bold text-white"
              title={`${locked} more ${locked === 1 ? "photo unlocks" : "photos unlock"} when you buy her`}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" className="h-3.5 w-3.5 fill-none stroke-brand-400" strokeWidth="2" strokeLinecap="round">
                <rect x="4" y="9" width="12" height="8.5" rx="2" />
                <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
              </svg>
              +{locked}
            </span>
          </li>
        )}
      </ul>
      {locked > 0 && (
        <p className="mt-2.5 text-center text-xs text-neutral-400">
          {locked} more {locked === 1 ? "photo unlocks" : "photos unlock"} when you buy her
        </p>
      )}
    </div>
  );
}
