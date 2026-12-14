"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { listingPath } from "@/lib/marketplace/slug";
import { SharePopover } from "@/components/marketplace/share-popover";
import { BookmarkIcon, ShareIcon } from "@/components/icons";
import { BuyButton } from "@/components/marketplace/buy-button";
import { PersonaCheckout } from "@/components/marketplace/persona-checkout";
import { HeartButton } from "@/components/marketplace/heart-button";
import { useToast } from "@/components/toast";
import { formatPrice, type PublicListing } from "@/lib/marketplace/view";

const SAVED_KEY = "ms.savedPersonas";

function readSaved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const roundBtn =
  "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-neutral-100 transition-all hover:border-neutral-500 hover:bg-neutral-800 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";

/** Buy pill with round Heart, Share and Save buttons beside it. Save is kept in this browser only. */
export function PersonaActions({
  listing,
  signedIn,
  likes,
  isAdmin = false,
  onLikeChange,
}: {
  listing: PublicListing;
  signedIn: boolean;
  likes: { likes: number; liked: boolean };
  /** Admins' hearts add one per press. */
  isAdmin?: boolean;
  /** Tells the page the heart changed, so the Likes card follows it. */
  onLikeChange?: (likes: { likes: number; liked: boolean }) => void;
}) {
  const { toast, show } = useToast();
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(readSaved().includes(listing.id)), [listing.id]);

  function toggleSave() {
    const now = readSaved();
    const next = now.includes(listing.id) ? now.filter((x) => x !== listing.id) : [...now, listing.id];
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked: the button still reflects this visit.
    }
    const isSaved = next.includes(listing.id);
    setSaved(isSaved);
    show(isSaved ? "Saved on this device." : "Removed from saved.");
  }

  const [shareOpen, setShareOpen] = useState(false);
  const closeShare = useCallback(() => setShareOpen(false), []);
  async function share() {
    const url = `${window.location.origin}${listingPath(listing)}`;
    // Mouse and trackpad screens get the pop-up (copy, X, Reddit, Telegram); touch screens get the device's share sheet.
    if (window.matchMedia("(pointer: fine)").matches) {
      setShareOpen((o) => !o);
      return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: `${listing.name} on ModelSpawn`, url });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      show("Link copied.");
    } catch {
      show("Copy the address from your browser's bar.");
    }
  }

  return (
    <>
      {/* items-start: the Buy panel opens under the button and the round buttons stay beside it. */}
      <div className="relative flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          {listing.state === "sold" ? (
            <BuyButton listingId={listing.id} sold signedIn={signedIn} label="Sold" onBuy={() => {}} />
          ) : (
            // The branded Buy button: the ways to pay open under it (a bottom sheet on phones), with her held for 15 minutes (and a countdown) while they pay.
            <PersonaCheckout listingId={listing.id} name={listing.name} priceCents={listing.priceCents} signedIn={signedIn} />
          )}
        </div>
        <HeartButton listingId={listing.id} name={listing.name} initialLikes={likes.likes} initialLiked={likes.liked} unlimited={isAdmin} onChange={onLikeChange} variant="solid" className="!h-12 !min-w-12" />
        <button type="button" onClick={share} aria-label={`Share ${listing.name}`} aria-expanded={shareOpen} className={cn(roundBtn, shareOpen && "border-brand-500 bg-brand-500/15")}>
          <ShareIcon className="h-5 w-5" />
        </button>
        {shareOpen && (
          <SharePopover
            name={listing.name}
            url={`${typeof window === "undefined" ? "" : window.location.origin}${listingPath(listing)}`}
            onClose={closeShare}
            onCopied={(ok) => show(ok ? "Link copied." : "Copy the address from your browser's bar.")}
          />
        )}
        <button type="button" onClick={toggleSave} aria-pressed={saved} aria-label={saved ? `Remove ${listing.name} from saved` : `Save ${listing.name}`} className={roundBtn}>
          <BookmarkIcon className="h-5 w-5" filled={saved} />
        </button>
      </div>
      {toast}
    </>
  );
}
