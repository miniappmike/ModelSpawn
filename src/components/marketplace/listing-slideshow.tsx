"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChevronIcon } from "@/components/icons";
import { slideStep } from "@/lib/marketplace/view";
import { linkFailed } from "@/components/marketplace/fresh-links";

/**
 * A swipeable picture slideshow used on cards and on the persona page.
 * - Only the current, previous and next pictures are in the page, and all but the first are lazy-loaded.
 * - It claims sideways swipes (touch-action: pan-y) and moves the pictures itself. Swiping past either end calls
 *   `onEdge`, so a card can hand the swipe on to the carousel around it.
 * - A tap or click that isn't a swipe calls `onTap` (the card uses it to open the persona).
 * - Arrows, dots and the arrow keys all work; the arrows and dots never trigger the card's link. The arrows and keys loop:
 *   past the last picture is the first again (and back from the first is the last). A swipe past either end still goes
 *   to `onEdge`, so on a phone a swipe at the last picture moves on to the next card.
 * - An optional `video` (her page only) is the first slide: silent, looping, playing by itself while it's showing. A tap
 *   or click pauses and resumes it (so does the "Preview video" button and Space). With reduced motion it starts paused.
 * - On her page (`variant="hero"`) the slides are a deck of cards: the next two peek out behind the front one, and moving
 *   on throws the front card off to the left (going back brings it back in). It loops: past the last slide is the first
 *   again. An optional `end` slide comes last (the locked "her full set" card). With reduced motion the cards just fade.
 */
export function ListingSlideshow({
  images: pictures,
  video = null,
  videoSpeed = 1,
  name,
  variant = "card",
  onEdge,
  onTap,
  eager = false,
  className,
  jumpTo,
  onIndexChange,
  end,
}: {
  images: { id: string; url: string }[];
  /** A link to her preview video, shown first. Leave out (cards) for pictures only. */
  video?: string | null;
  videoSpeed?: number;
  name: string;
  variant?: "card" | "hero";
  onEdge?: (dir: -1 | 1) => void;
  onTap?: () => void;
  /** Load the first picture straight away (the one at the top of the screen). */
  eager?: boolean;
  className?: string;
  /** Show this slide (the video, when there is one, is slide 0). Her page's thumbnails use it; `n` makes each tap count. */
  jumpTo?: { index: number; n: number };
  /** Told the slide on show whenever it changes, so her page's thumbnails can follow swipes. */
  onIndexChange?: (index: number) => void;
  /** Her page: one more slide after the pictures (its own content, in the same card). */
  end?: { label: string; content: ReactNode };
}) {
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; id: number; claimed: boolean; moved: number } | null>(null);
  const [videoFailed, setVideoFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  // A fresh link (the page asked for new ones) gets another try.
  useEffect(() => setVideoFailed(false), [video]);
  const hasVideo = !!video && !videoFailed;
  // The video is slide 0; pictures follow. Without one, this is just the pictures.
  const images: { id: string; url: string; video?: true }[] = hasVideo ? [{ id: "preview-video", url: video, video: true }, ...pictures] : pictures;
  const hero = variant === "hero";
  // Her page: a looping deck of cards.
  const deck = hero;
  const total = images.length + (end ? 1 : 0);
  const many = total > 1;
  const onVideo = hasVideo && index === 0;
  const onEnd = !!end && index === images.length;
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (jumpTo && jumpTo.index >= 0 && jumpTo.index < total) setIndex(jumpTo.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.n]);
  useEffect(() => {
    onIndexChange?.(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // People who ask for reduced motion get the video paused until they start it.
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setPaused(true);
      setReduced(true);
    }
  }, []);
  // Swiping through photos can unmount the video. Restore the rate on return.
  useEffect(() => {
    const v = player.current;
    if (!onVideo || !v) return;
    v.defaultPlaybackRate = videoSpeed;
    v.playbackRate = videoSpeed;
  }, [onVideo, video, videoSpeed]);

  // It plays only while it's the slide on show and nobody paused it.
  useEffect(() => {
    const v = player.current;
    if (!v) return;
    // A load error can happen before React is listening (the server sent the <video>), so check for one here too.
    if (v.error || v.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) return setVideoFailed(true);
    // A browser that refuses to start it shows it paused (tap to play); a play cut short by a swipe is ignored.
    if (onVideo && !paused) void v.play().catch((e: unknown) => e instanceof DOMException && e.name === "NotAllowedError" && setPaused(true));
    else v.pause();
  }, [onVideo, paused]);

  function togglePause() {
    setPaused((p) => !p);
  }

  /** `swipe`: a finished swipe on a card, which hands on to the carousel at either end instead of looping. */
  function go(dir: -1 | 1, swipe = false) {
    if (deck || !swipe) {
      if (total > 1) setIndex((index + dir + total) % total);
      return;
    }
    const step = slideStep(index, dir, images.length);
    setIndex(step.index);
    if (step.edge) onEdge?.(step.edge);
  }

  function down(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // A pop-up opened from inside a slide (the Buy dialog) isn't part of the swipe area, even though its events pass by here.
    if (!e.currentTarget.contains(e.target as Node)) return;
    gesture.current = { x: e.clientX, y: e.clientY, id: e.pointerId, claimed: false, moved: 0 };
  }
  function move(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    g.moved = Math.max(g.moved, Math.abs(dx), Math.abs(dy));
    if (!many) return;
    if (!g.claimed && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      g.claimed = true;
      box.current?.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    if (g.claimed) {
      // Pulling past the first or last picture is stiffer, so it's clear you're at the end.
      const atEdge = !deck && ((index === 0 && dx > 0) || (index === images.length - 1 && dx < 0));
      setDragX(atEdge ? dx * 0.35 : dx);
    }
  }
  function up(e: React.PointerEvent) {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    setDragging(false);
    setDragX(0);
    if (g.claimed) {
      const width = box.current?.clientWidth ?? 300;
      if (Math.abs(dx) > Math.min(60, width * 0.16)) go(dx < 0 ? 1 : -1, true);
    } else if (g.moved < 6) {
      if (onVideo && !onTap) togglePause();
      else onTap?.();
    }
  }
  function cancel() {
    gesture.current = null;
    setDragging(false);
    setDragX(0);
  }
  function key(e: React.KeyboardEvent) {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (onVideo && e.key === " " && e.target === e.currentTarget) {
      e.preventDefault();
      return togglePause();
    }
    if (!many || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    // Handled here, so the carousel around a card doesn't also move.
    e.preventDefault();
    e.stopPropagation();
    go(e.key === "ArrowRight" ? 1 : -1);
  }

  // Cards: each picture's place relative to the one on show, counted round the loop, so the first picture waits just
  // right of the last (and the last just left of the first) and the arrows slide the right way when they wrap. While a
  // swipe pulls past an end there is no wrapped neighbour to show, since that swipe goes on to the next card.
  const n = images.length;
  const place = (i: number) => {
    const d = i - index;
    if (n < 3 || dragging) return d;
    return d > n / 2 ? d - n : d < -n / 2 ? d + n : d;
  };
  const visible = images.map((img, i) => ({ img, i, at: place(i) })).filter(({ at }) => Math.abs(at) <= 1);

  return (
    <div className={cn("group/show absolute inset-0", className)}>
      <div
        ref={box}
        role="group"
        aria-roledescription="carousel"
        aria-label={hasVideo ? `${name} preview video and photos` : `${name} preview photos`}
        tabIndex={many || hasVideo ? 0 : -1}
        onKeyDown={key}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        className={cn(
          "absolute inset-0 outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70",
          // With one picture there is nothing to swipe, so the page and the carousel keep their own scrolling.
          many ? "touch-pan-y" : "touch-manipulation",
          // The deck's cards peek out and fly off past its edges; each card clips its own picture.
          deck ? "isolate rounded-[2rem] focus-visible:ring-offset-0" : "overflow-hidden",
          onTap && "cursor-pointer",
        )}
      >
        {images.length === 0 && (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-neutral-800 to-neutral-950 font-poster text-8xl text-neutral-600" aria-hidden="true">
            {name.slice(0, 1).toUpperCase()}
          </div>
        )}
        {deck &&
          [...images.map((img, i) => ({ key: img.id, img, i })), ...(end ? [{ key: "end", img: null, i: images.length }] : [])].map(({ key, img, i }) => (
            <div
              key={key}
              aria-hidden={i !== index || undefined}
              inert={i !== index}
              className={cn(
                "absolute inset-0 overflow-hidden rounded-[2rem] bg-neutral-900 shadow-[0_40px_70px_-20px_rgb(0_0_0/0.95)] ring-1 ring-white/10 [backface-visibility:hidden]",
                !dragging && (reduced ? "transition-opacity duration-200" : "transition-[transform,opacity] duration-[600ms] ease-[cubic-bezier(0.65,0,0.35,1)]"),
              )}
              style={deckPose((i - index + total) % total, total, reduced, dragX)}
            >
              {!img ? (
                end?.content
              ) : img.video ? (
                <video
                  ref={player}
                  src={img.url}
                  poster={pictures[0]?.url}
                  muted
                  loop
                  playsInline
                  autoPlay={!paused}
                  preload="auto"
                  disablePictureInPicture
                  aria-label={`${name} preview video`}
                  onError={() => {
                setVideoFailed(true);
                linkFailed();
              }}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    setProgress(v.duration ? v.currentTime / v.duration : 0);
                  }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- signed storage links, not optimisable by next/image
                <img
                  src={img.url}
                  alt={`${name} preview ${hasVideo ? i : i + 1}`}
                  loading={i === 0 && eager ? "eager" : "lazy"}
                  decoding="async"
                  draggable={false}
                  onError={linkFailed}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </div>
          ))}
        {!deck && visible.map(({ img, i, at }) =>
          img.video ? (
            <video
              key={img.id}
              ref={player}
              src={img.url}
              // The first picture shows while the video loads.
              poster={pictures[0]?.url}
              muted
              loop
              playsInline
              autoPlay={!paused}
              preload="auto"
              disablePictureInPicture
              aria-label={`${name} preview video`}
              aria-hidden={i !== index || undefined}
              onError={() => {
                setVideoFailed(true);
                linkFailed();
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setProgress(v.duration ? v.currentTime / v.duration : 0);
              }}
              className={cn("absolute inset-0 h-full w-full object-cover", !dragging && "transition-transform duration-[420ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]")}
              style={{ transform: `translate3d(calc(${at * 100}% + ${dragX}px), 0, 0)` }}
            />
          ) : (
          // eslint-disable-next-line @next/next/no-img-element -- signed storage links, not optimisable by next/image
          <img
            key={img.id}
            src={img.url}
            alt={`${name} preview ${i + 1}`}
            aria-hidden={i !== index || undefined}
            loading={i === 0 && eager ? "eager" : "lazy"}
            decoding="async"
            draggable={false}
            onError={linkFailed}
            className={cn("absolute inset-0 h-full w-full object-cover", !dragging && "transition-transform duration-[420ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]")}
            style={{ transform: `translate3d(calc(${at * 100}% + ${dragX}px), 0, 0)` }}
          />
          ),
        )}
      </div>

      {onVideo && (
        <>
          {/* Above the swipe area, so it never starts a swipe. Left of the page's own back button on phones. */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              togglePause();
            }}
            aria-label={paused ? "Play the preview video" : "Pause the preview video"}
            aria-pressed={paused}
            className="absolute top-4 left-16 z-20 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-semibold text-white ring-1 ring-white/15 backdrop-blur-md transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:left-4"
          >
            {paused ? (
              <svg viewBox="0 0 10 10" aria-hidden="true" className="h-3 w-3 fill-brand-400"><path d="M2 1l7 4-7 4z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 fill-none stroke-brand-400" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3" />
              </svg>
            )}
            Preview video
          </button>
          {paused && (
            <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow-[0_10px_30px_rgb(0_0_0/0.5)]">
              <svg viewBox="0 0 10 10" className="ml-1 h-6 w-6 fill-brand-500"><path d="M2 1l7 4-7 4z" /></svg>
            </span>
          )}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/55 to-transparent px-5 pt-10 pb-4">
            <p className="mb-2 text-center text-xs font-medium text-white/75">{paused ? "Tap to play" : "Tap to pause"}</p>
            <div className="h-[3px] overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round(progress * 1000) / 10}%` }} />
            </div>
          </div>
        </>
      )}

      {many && (
        <>
          <p className="sr-only" aria-live="polite">
            {onEnd ? end.label : hasVideo ? (index === 0 ? "Preview video" : `Photo ${index} of ${pictures.length}`) : `Photo ${index + 1} of ${images.length}`}
          </p>
          {(["prev", "next"] as const).map((side) => {
            const dir = side === "prev" ? -1 : 1;
            return (
              <button
                key={side}
                type="button"
                aria-label={`${side === "prev" ? "Previous" : "Next"} photo of ${name}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  go(dir);
                }}
                className={cn(
                  "absolute top-1/2 z-20 flex -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md transition-all hover:bg-black/70 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 active:scale-90 disabled:pointer-events-none disabled:opacity-0",
                  hero ? "h-10 w-10" : "h-7 w-7 sm:h-9 sm:w-9",
                  side === "prev" ? "left-2 sm:left-3" : "right-2 sm:right-3",
                  // On a mouse device the arrows appear on hover; on a phone they're small and always there.
                  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/show:opacity-100 [@media(hover:hover)]:group-focus-within/show:opacity-100",
                )}
              >
                <ChevronIcon className={cn("h-4 w-4", side === "prev" && "rotate-180")} />
              </button>
            );
          })}
          <div className={cn("absolute inset-x-0 z-20 flex justify-center gap-1.5 px-10", hero ? "-bottom-7" : "top-2.5")} role="tablist" aria-label="Choose photo">
            {[...images, ...(end ? [{ id: "end", url: "", video: undefined }] : [])].map((img, i) => (
              <button
                key={img.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={img.id === "end" ? `Show: ${end?.label}` : hasVideo ? (i === 0 ? "Show the preview video" : `Show photo ${i}`) : `Show photo ${i + 1}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIndex(i);
                }}
                // A roomy tap area around a small visible dot.
                className="group/dot -my-2 flex h-6 items-center px-0.5 focus-visible:outline-none"
              >
                <span
                  className={cn(
                    "block h-1.5 rounded-full transition-all duration-300 group-focus-visible/dot:ring-2 group-focus-visible/dot:ring-white",
                    i === index ? "w-5 bg-white" : "w-1.5 bg-white/45 group-hover/dot:bg-white/80",
                  )}
                />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Where a card of her page's deck rests, `k` places after the one on show (of `n`). The front card follows a drag; the
 * next two peek out to the right, tilted and a little smaller; the one before is off to the left, faded out, so moving
 * on throws the front card there and going back brings it in. With reduced motion only the front card shows.
 */
function deckPose(k: number, n: number, reduced: boolean, dragX: number): CSSProperties {
  if (reduced) return { opacity: k === 0 ? 1 : 0, zIndex: k === 0 ? 2 : 1 };
  if (k === 0) return { transform: `translate3d(${dragX}px, 0, 0) rotate(${dragX / 24}deg)`, opacity: 1, zIndex: 30 };
  if (n > 2 && k === n - 1) return { transform: "translate3d(-125%, 20px, 0) rotate(-18deg) scale(0.96)", opacity: 0, zIndex: 40 };
  const d = Math.min(k, 2);
  return { transform: `translate3d(${14 * d}px, 0, 0) rotate(${4 * d}deg) scale(${1 - 0.05 * d})`, opacity: k > 2 ? 0 : 1, zIndex: 30 - k };
}
