"use client";

import Link from "next/link";
import { linkFailed } from "@/components/marketplace/fresh-links";
import { PosterName } from "@/components/marketplace/poster-name";
import { ViewTransition, useEffect, useState } from "react";
import { BackIcon } from "@/components/icons";
import { AdminListingControls } from "@/components/admin-listing-controls";
import { Bio } from "@/components/marketplace/bio";
import { DealTag } from "@/components/marketplace/deal-tag";
import { hasLooks, LookFacts } from "@/components/marketplace/look-facts";
import { ListingSlideshow } from "@/components/marketplace/listing-slideshow";
import { MoreModels, StillAvailable } from "@/components/marketplace/more-models";
import { PersonaActions } from "@/components/marketplace/persona-actions";
import { PersonaCheckout } from "@/components/marketplace/persona-checkout";
import { splitName } from "@/lib/marketplace/slug";
import { StatCards, type Stat } from "@/components/marketplace/stat-cards";
import { ToolList } from "@/components/marketplace/tool-list";
import { WhyBuilt } from "@/components/marketplace/why-built";
import { looksBeside, type MoreModel } from "@/lib/marketplace/more-models";
import { cn } from "@/lib/utils";
import { liveStats, recordView, type LiveStats } from "@/lib/marketplace/view-actions";
import {
  daysSince,
  formatPrice,
  marketQuery,
  type ListingStat,
  type PublicListing,
} from "@/lib/marketplace/view";
import { verifiedDealPercent } from "@/lib/marketplace/listing-input";

/** What the buyer gets. The reference photos line gives the real number when it's known ("10 Reference Photos"). */
function youGet(references: number): string[] {
  return [
    "Full-size face and body sheets",
    references > 0
      ? `${references} Reference ${references === 1 ? "Photo" : "Photos"}`
      : "Her reference photos",
    "Her full written profile",
    "Yours alone: she's never sold again",
  ];
}

/** No suggestions: the listing preview, or a marketplace with nobody else for sale. */
const NO_MORE: { models: MoreModel[]; total: number } = { models: [], total: 0 };

/**
 * The persona page: hero pictures, poster name, looks, actions, bio, rolling stat cards and what you get, then full-width
 * bands with the tools she works in and More Models. Once she's sold, the other models move up under the Sold button
 * and what you get and the tools go. Plain props only.
 */
export function PersonaDetail({
  listing,
  likes,
  stat,
  isAdmin,
  editHref = null,
  signedIn,
  backHref = "/marketplace",
  preview = false,
  more = NO_MORE,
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
  /**
   * The listing editor's "Preview listing" pop-up: draws her page exactly as shoppers will see it, but counts no view,
   * fetches no live stats, has no back arrow or admin box, and its Buy, heart and share buttons do nothing.
   */
  preview?: boolean;
  /** Other models still for sale, and how many are for sale in all. */
  more?: { models: MoreModel[]; total: number };
}) {
  // Count this visit once the page is open (every visit counts; errors are ignored).
  // Her stat cards stay live: this visit's view, the visitor's own heart at once, and everyone else's views and hearts
  // every 15 seconds while the page is on screen. Views count at most 5 per person.
  const [live, setLive] = useState<LiveStats>({ views: stat.views, likes: likes.likes, rank: stat.rank, liked: likes.liked });
  useEffect(() => {
    if (preview) return;
    let gone = false;
    const take = (s: LiveStats | null) => {
      if (s && !gone) setLive(s);
    };
    void recordView(listing.id).then(take, () => {});
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void liveStats(listing.id).then(take, () => {});
    }, 15_000);
    return () => {
      gone = true;
      window.clearInterval(timer);
    };
  }, [listing.id, preview]);

  const sold = listing.state === "sold";
  // The thumbnails under her picture and the slideshow follow each other.
  const [slide, setSlide] = useState(0);
  const [jump, setJump] = useState<{ index: number; n: number } | undefined>();
  const refs = listing.references ?? { total: 0, shown: 0 };
  const locked = Math.max(0, refs.total - refs.shown);
  // The last card of her deck: what the buyer gets beyond these pictures, with a Buy button. Not once she's sold.
  const showLocked = locked > 0 && !sold;
  const deal = sold
    ? null
    : verifiedDealPercent(listing.priceCents);
  // Her looks sit beside her name where there's room for both, else in a row under her bio (always on phones and in the
  // preview, whose window is narrower than the screen).
  const beside = preview || !hasLooks(listing.looks) ? "never" : looksBeside(listing.name);
  const stackAt = { xl: "hidden xl:grid", "2xl": "hidden 2xl:grid", never: "hidden" }[beside];
  const rowUntil = { xl: "xl:hidden", "2xl": "2xl:hidden", never: "" }[beside];
  // With the row her details run longer, so her picture grows to match and no gap opens under it.
  const pictureWidth = !hasLooks(listing.looks) || sold ? "lg:max-w-[30rem]" : { xl: "lg:max-w-[32rem] xl:max-w-[30rem]", "2xl": "lg:max-w-[32rem] 2xl:max-w-[30rem]", never: "lg:max-w-[32rem] 2xl:max-w-[35rem]" }[beside];
  const age = daysSince(listing.publishedAt);
  const stats: Stat[] = [
    // Virality Rank: 1 = the most viewed and liked persona still for sale. Sold personas have no rank.
    sold
      ? { label: "Rank", value: "Sold" }
      : live.rank === null
        ? { label: "Rank", value: "-", caption: "by views + likes" }
        : {
            label: "Rank",
            value: live.rank,
            prefix: "#",
            caption: "by views + likes",
          },
    {
      label: "Views",
      value: live.views,
      unit: live.views === 1 ? "view" : "views",
      caption: "times her page was opened",
    },
    // Same number as the heart beside the Buy button.
    {
      label: "Likes",
      value: live.likes,
      unit: live.likes === 1 ? "like" : "likes",
    },
    age === null
      ? { label: "Listed", value: "New" }
      : age === 0
        ? { label: "Listed", value: "Today" }
        : {
            label: "Listed",
            value: age,
            unit: age === 1 ? "day ago" : "days ago",
          },
  ];

  return (
    <div className="animate-fade-in">
      {!preview && <Link
        href={backHref}
        scroll={false}
        aria-label="Back to the marketplace"
        className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900/90 text-neutral-100 shadow-lg transition-all hover:border-neutral-500 hover:bg-neutral-800 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 max-sm:hidden"
      >
        <BackIcon />
      </Link>}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        {/* Hero pictures floating over a faint orbit ring. */}
        <div className={`relative overflow-x-clip lg:sticky lg:self-start ${preview ? "lg:top-6" : "lg:top-28"}`}>
          {!preview && <Link
            href={backHref}
            scroll={false}
            aria-label="Back to the marketplace"
            className="absolute top-2 left-0 z-30 flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900/90 text-neutral-100 shadow-lg backdrop-blur transition-all active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 sm:hidden"
          >
            <BackIcon />
          </Link>}
          <div className={cn("relative mx-auto w-full max-w-[22rem] pt-2 pb-10 sm:max-w-[26rem]", pictureWidth)}>
            <svg
              viewBox="0 0 400 520"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-[1.22] overflow-visible"
            >
              <ellipse
                cx="200"
                cy="270"
                rx="215"
                ry="105"
                fill="none"
                stroke="white"
                strokeOpacity="0.1"
                strokeWidth="1.5"
                strokeDasharray="2 7"
                strokeLinecap="round"
                transform="rotate(-14 200 270)"
              />
              <ellipse
                cx="200"
                cy="270"
                rx="178"
                ry="84"
                fill="none"
                stroke="rgb(232 38 94)"
                strokeOpacity="0.22"
                strokeWidth="1"
                transform="rotate(-14 200 270)"
              />
            </svg>
            <ViewTransition
              name={`persona-img-${listing.id}`}
              share="persona-morph"
              default="none"
            >
              {/* Each card of the deck has its own rounded corners, ring and shadow. */}
              <div
                className={`relative aspect-[3/4.2] rounded-[2rem] ${sold ? "saturate-[0.6]" : ""}`}
              >
                <ListingSlideshow
                  images={listing.images}
                  video={listing.video}
                  videoSpeed={listing.videoSpeed}
                  name={listing.name}
                  variant="hero"
                  eager
                  jumpTo={jump}
                  onIndexChange={setSlide}
                  end={
                    showLocked
                      ? {
                          label: `${locked} more photos for her buyer`,
                          content: (
                            <LockedSlide
                              listing={listing}
                              locked={locked}
                              signedIn={signedIn}
                              preview={preview}
                            />
                          ),
                        }
                      : undefined
                  }
                />
              </div>
            </ViewTransition>
          </div>
          <Thumbnails
            className={pictureWidth}
            listing={listing}
            slide={slide}
            locked={locked}
            lockedIndex={
              showLocked
                ? (listing.video ? 1 : 0) + listing.images.length
                : null
            }
            onPick={(index) => setJump((j) => ({ index, n: (j?.n ?? 0) + 1 }))}
          />
        </div>

        <div className="min-w-0 space-y-6 lg:pt-6">
          <div className="text-center lg:text-left">
            <div className="flex items-start gap-7">
              <ViewTransition
                name={`persona-name-${listing.id}`}
                share="persona-morph"
                default="none"
              >
                <h1 className="min-w-0 flex-1 font-poster text-[4.6rem] leading-[0.85] tracking-wide text-white uppercase [text-wrap:balance] sm:text-[6rem] lg:text-[7.5rem]">
                  <PosterName name={listing.name} />
                </h1>
              </ViewTransition>
              <LookFacts looks={listing.looks} layout="stack" className={stackAt} />
            </div>
            {(listing.tagline || deal !== null) && (
              <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-base text-neutral-300 lg:justify-start">
                {listing.tagline && <span>{listing.tagline}</span>}
                {deal !== null && <DealTag priceCents={listing.priceCents} />}
              </p>
            )}
            {listing.tags.length > 0 && (
              <ul
                className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start"
                aria-label="Tags"
                inert={preview}
              >
                {listing.tags.map((t) => (
                  <li
                    key={t}
                  >
                    <Link
                      href={`/marketplace${marketQuery({ filter: { looks: {}, q: t } })}`}
                      className="block rounded-full border border-neutral-700 bg-neutral-900 px-3.5 py-1.5 text-[13px] font-medium text-neutral-200 transition hover:border-brand-500/60 hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                    >
                      {t}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* In the preview the buttons are drawn but can't be pressed (nothing is bought, liked or shared). */}
          <div inert={preview} title={preview ? "Buttons work once she's live" : undefined}>
            <PersonaActions
              listing={listing}
              signedIn={signedIn}
              likes={{ likes: live.likes, liked: live.liked }}
              isAdmin={isAdmin}
              onLikeChange={(l) => setLive((s) => ({ ...s, ...l }))}
            />
          </div>

          {sold && <StillAvailable models={more.models} soldName={listing.name} />}

          {listing.bio && <Bio text={listing.bio} />}

          {/* Tapping a look leaves the page, so not from the editor's preview. */}
          {hasLooks(listing.looks) && (
            <div inert={preview} className={rowUntil}>
              <LookFacts looks={listing.looks} layout="row" />
            </div>
          )}

          <StatCards stats={stats} />

          {!sold && <section className="panel p-5" aria-labelledby="you-get">
            <h2
              id="you-get"
              className="font-display text-base font-bold text-neutral-50"
            >
              What you get
            </h2>
            <ul className="mt-3 grid gap-x-5 gap-y-2.5 text-sm text-neutral-300 sm:grid-cols-2 sm:gap-y-3.5">
              {youGet(refs.total).map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <svg
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 fill-none stroke-brand-400"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                  </svg>
                  {t}
                </li>
              ))}
            </ul>
          </section>}

          {isAdmin && !preview && (
            <section className="panel p-5" aria-label="Admin controls">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
                  Admin
                </p>
                {editHref && (
                  <Link
                    href={editHref}
                    className="rounded-lg border border-neutral-700 px-3 py-1.5 text-sm font-semibold text-neutral-100 transition-colors hover:border-neutral-500 hover:bg-neutral-800"
                  >
                    Edit listing
                  </Link>
                )}
              </div>
              <AdminListingControls
                listingId={listing.id}
                status={listing.status}
                priceCents={listing.priceCents}
                holdActive={listing.holdActive}
                name={listing.name}
              />
            </section>
          )}
        </div>
      </div>

      {!sold && <ToolList />}
      {!sold && <MoreModels models={more.models} total={more.total} />}
      <WhyBuilt inert={preview} />
    </div>
  );
}

/**
 * A row of small pictures under her big one: the video (when she has one), each picture shown, and a locked "+N" tile
 * for the reference photos only the buyer gets. Tapping one shows it above. Nothing private is sent: the locked tile is
 * just a number.
 */
function Thumbnails({
  className,
  listing,
  slide,
  locked,
  lockedIndex,
  onPick,
}: {
  /** Her picture's widest size on a computer, so the row lines up with it. */
  className: string;
  listing: PublicListing;
  slide: number;
  locked: number;
  /** The locked card's place in the deck, or null when there is none (she's sold): the tile then just shows the count. */
  lockedIndex: number | null;
  onPick: (index: number) => void;
}) {
  const hasVideo = !!listing.video;
  const items = [
    ...(hasVideo
      ? [{ id: "video", url: listing.images[0]?.url ?? "", video: true }]
      : []),
    ...listing.images.map((i) => ({ ...i, video: false })),
  ];
  if (items.length < 2 && !locked) return null;
  return (
    <div className={cn("relative z-10 mx-auto -mt-3 w-full max-w-[26rem]", className)}>
      <ul
        className="flex justify-center gap-1.5 sm:gap-2"
        aria-label={`${listing.name}'s pictures`}
      >
        {items.map((it, i) => (
          <li key={it.id} className="min-w-0 max-w-14 flex-1">
            <button
              type="button"
              onClick={() => onPick(i)}
              aria-label={
                it.video
                  ? "Show the preview video"
                  : `Show photo ${hasVideo ? i : i + 1}`
              }
              aria-current={i === slide}
              className={`relative block aspect-[3/4] w-full overflow-hidden rounded-[10px] ring-1 ring-white/10 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${i === slide ? "outline-2 outline-offset-2 outline-brand-500" : "opacity-60 hover:opacity-100"}`}
            >
              {it.video ? (
                // The video's tile: a pink-tinted card with a pink play button and a VIDEO label (not a photo).
                <span className="flex h-full w-full flex-col items-center justify-center gap-[3px] bg-[linear-gradient(160deg,rgb(232_38_94/0.35),#1d1d22_70%)]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-b from-[#f7487a] to-[#e8265e] shadow-[0_4px_14px_-4px_rgb(232_38_94/0.8)]">
                    <svg
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                      className="ml-px h-2.5 w-2.5 fill-white"
                    >
                      <path d="M6 4l11 6-11 6z" />
                    </svg>
                  </span>
                  <span className="text-[9px] font-bold tracking-[0.06em] text-neutral-300">
                    VIDEO
                  </span>
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                it.url && (
                  <img
                    src={it.url}
                    alt=""
                    loading="lazy"
                    onError={linkFailed}
                    className="h-full w-full object-cover object-top"
                  />
                )
              )}
            </button>
          </li>
        ))}
        {locked > 0 && (
          <li className="min-w-0 max-w-14 flex-1">
            {(() => {
              const look =
                "flex aspect-[3/4] w-full flex-col items-center justify-center gap-0.5 rounded-[10px] border border-dashed border-brand-500/60 bg-[repeating-linear-gradient(135deg,#1d1d23_0_6px,#17171c_6px_12px)] text-xs font-bold text-white";
              const inner = (
                <>
                  <svg
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    className="h-3.5 w-3.5 fill-none stroke-brand-400"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <rect x="4" y="9" width="12" height="8.5" rx="2" />
                    <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
                  </svg>
                  +{locked}
                </>
              );
              const tip = `${locked} more ${locked === 1 ? "photo unlocks" : "photos unlock"} when you buy her`;
              return lockedIndex === null ? (
                <span className={look} title={tip}>
                  {inner}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onPick(lockedIndex)}
                  aria-label={`Show what her buyer gets: ${tip}`}
                  aria-current={slide === lockedIndex}
                  className={`${look} transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${slide === lockedIndex ? "outline-2 outline-offset-2 outline-brand-500" : "hover:border-brand-400"}`}
                >
                  {inner}
                </button>
              );
            })()}
          </li>
        )}
      </ul>
      {locked > 0 && (
        <p className="mt-2.5 text-center text-xs text-neutral-400">
          {locked} more {locked === 1 ? "photo unlocks" : "photos unlock"} when
          you buy her
        </p>
      )}
    </div>
  );
}

/** The last card of her deck: three locked cards fanned out, what the buyer gets, and a Buy button. Nothing private. */
function LockedSlide({
  listing,
  locked,
  signedIn,
  preview = false,
}: {
  listing: PublicListing;
  locked: number;
  signedIn: boolean;
  preview?: boolean;
}) {
  const stripes =
    "bg-[repeating-linear-gradient(135deg,#1d1d23_0_6px,#17171c_6px_12px)]";
  const ghost = `absolute top-0 left-1/2 aspect-[3/4] w-[24cqw] max-w-28 rounded-[14px] border border-dashed ${stripes} shadow-[0_18px_30px_-12px_#000]`;
  const gets = [
    `${locked} more reference ${locked === 1 ? "photo" : "photos"}`,
    "Full-size face and body sheets",
    "Her full written profile",
    "Ownership: she's never sold again",
  ];
  return (
    // Sizes follow the card's width (container units), so it fits a small phone and a big desktop card alike.
    <div className={`@container absolute inset-0 text-white ${stripes}`}>
      <div className="flex h-full flex-col justify-center px-[7.5cqw] py-[7cqw]">
        <div
          aria-hidden="true"
          className="relative mx-auto mb-[4cqw] h-[33cqw] max-h-36 w-full"
        >
          <span
            className={`${ghost} -ml-[24cqw] -rotate-9 border-brand-500/50`}
          />
          <span
            className={`${ghost} ml-[0.5cqw] rotate-8 border-brand-500/50`}
          />
          <span
            className={`${ghost} -ml-[12.5cqw] flex w-[25cqw] flex-col items-center justify-center gap-1 border-brand-500/70 text-[clamp(16px,5cqw,22px)] font-extrabold shadow-[0_18px_30px_-10px_#000]`}
          >
            <svg
              viewBox="0 0 20 20"
              className="h-[clamp(18px,5.4cqw,24px)] w-[clamp(18px,5.4cqw,24px)] fill-none stroke-brand-400"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <rect x="4" y="9" width="12" height="8.5" rx="2" />
              <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
            </svg>
            +{locked}
          </span>
        </div>
        <p className="text-center font-display text-[clamp(19px,6.4cqw,28px)] leading-tight font-extrabold">
          Her full set is waiting
        </p>
        <ul className="mx-auto mt-[3.5cqw] mb-[5.5cqw] grid gap-[2.2cqw]">
          {gets.map((t) => (
            <li
              key={t}
              className="flex items-center gap-2.5 text-[clamp(13px,3.9cqw,15.5px)] text-neutral-200"
            >
              <svg
                viewBox="0 0 20 20"
                aria-hidden="true"
                className="h-4 w-4 shrink-0 fill-none stroke-brand-400"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 10.5l4 4 8-9" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
        {/* A dialog (and a bottom sheet on phones), since the card clips what's inside it. */}
        <div inert={preview}>
          <PersonaCheckout
            listingId={listing.id}
            name={listing.name}
            priceCents={listing.priceCents}
            signedIn={signedIn}
            inline={false}
            label={`Buy ${splitName(listing.name)[0]} · ${formatPrice(listing.priceCents)}`}
          />
        </div>
      </div>
    </div>
  );
}
