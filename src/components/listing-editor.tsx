"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AdminListingControls } from "@/components/admin-listing-controls";
import { DealTag } from "@/components/marketplace/deal-tag";
import { UploadIcon } from "@/components/icons";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useToast, type ToastLink } from "@/components/toast";
import { clipboardImages, usePasteTarget } from "@/components/paste-router";
import { createBrowserSupabase } from "@/lib/supabase/client";
import {
  addPreviewFromCharacter,
  addPreviewUpload,
  getOrCreateDraft,
  publishListing,
  discardDraft,
  discardListingChanges,
  removePreview,
  removePreviewVideo,
  reorderPreviews,
  requestPreviewVideoUpload,
  setPreviewVideo,
  setPreviewVideoSpeed,
  updateListingDetails,
  updateListingPrice,
  suggestListingCopy,
  getListingCounts,
  setListingCounts,
} from "@/app/(app)/characters/[id]/listing-actions";
import type { EditorListing } from "@/lib/marketplace/admin-data";
import type { LookLibrary, Looks } from "@/lib/marketplace/looks";
import { LookPicker } from "@/components/marketplace/look-picker";
import { ListingAvatarPicker } from "@/components/marketplace/listing-avatar-picker";
import { PromptWithHer } from "@/components/marketplace/prompt-with-her";
import { savedAgo } from "@/lib/marketplace/view";
import { listingPath, slugFitsName, slugify, splitName } from "@/lib/marketplace/slug";
import { ListingPreviewDialog, PreviewEyeIcon } from "@/components/marketplace/listing-preview";
import type { PublicListing } from "@/lib/marketplace/view";
import {
  MAX_PREVIEWS,
  MAX_PREVIEW_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  VIDEO_BUCKET,
  VIDEO_TYPES,
  DEFAULT_COMPARE_CENTS,
  centsToDollars,
  compareFor,
  dealPercent,
  isVideoType,
  dollarsToCents,
  publishBlockers,
  type ListingStatus,
} from "@/lib/marketplace/listing-input";

export interface OwnImage {
  which: string;
  label: string;
  url: string;
}

const STATUS: Record<ListingStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "bg-neutral-800 text-neutral-300 ring-neutral-700" },
  available: { label: "Live on marketplace", tone: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30" },
  reserved: { label: "Reserved (checkout in progress)", tone: "bg-amber-500/15 text-amber-300 ring-amber-500/30" },
  sold: { label: "Sold", tone: "bg-brand-500/15 text-brand-300 ring-brand-500/30" },
  delisted: { label: "Delisted", tone: "bg-neutral-800 text-neutral-400 ring-neutral-700" },
};

/**
 * The admin's "List on marketplace" panel for one character: price, the public profile, the preview pictures and the
 * publish button. Every change is saved by a server action that re-checks the caller is an admin.
 */
export function ListingEditor({
  characterId,
  characterName,
  characterLastName = null,
  listing,
  hasAssets,
  ownImages,
  library,
}: {
  characterId: string;
  characterName: string;
  /** Her last name from the character page; fills the listing's Last name (new listings and "Fill from her profile"). */
  characterLastName?: string | null;
  listing: EditorListing | null;
  hasAssets: boolean;
  ownImages: OwnImage[];
  /** Every look used on a listing so far, with counts (Hair color, Skin tone, Eye color). */
  library: LookLibrary;
}) {
  const router = useRouter();
  const { toast, show } = useToast();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  /** Runs a server action, shows its error or a toast, and reloads the page data. */
  function act<T extends { ok: boolean }>(fn: () => Promise<T | { ok: false; error: string }>, done?: string | { text: string; link: ToastLink }, after?: (r: T) => void) {
    setError(undefined);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError((r as { error: string }).error);
      else {
        if (typeof done === "string") show(done);
        else if (done) show(done.text, done.link);
        router.refresh();
        after?.(r as T);
      }
    });
  }

  const wrap = (children: React.ReactNode) => (
    <section id="marketplace" className="panel grid scroll-mt-28 gap-4 p-4 sm:p-5" aria-labelledby="marketplace-heading">
      <h2 id="marketplace-heading" className="text-lg font-semibold">Marketplace</h2>
      {children}
      {error && <p role="alert" className="rounded-md border border-red-800 p-3 text-sm text-red-300">{error}</p>}
      {toast}
    </section>
  );

  if (!listing) {
    return wrap(
      <>
        <p className="text-sm text-neutral-400">
          Sell {characterName} as a one-of-a-kind persona. Whoever buys her gets her own copy of the full pictures and profile, and nobody else can ever
          buy her. You set the price and choose the preview pictures people see first.
        </p>
        {!hasAssets && <p className="text-sm text-amber-300">To list her, first add a face sheet, body sheet or reference photo.</p>}
        <Button className="max-sm:w-full sm:w-fit" disabled={busy} onClick={() => act(() => getOrCreateDraft(characterId))}>
          {busy ? "Starting..." : "List on marketplace"}
        </Button>
      </>,
    );
  }

  // Re-mount the form when the saved data changes underneath it (after a save, publish or reorder).
  const formKey = `${listing.id}:${listing.status}:${listing.priceCents}:${listing.name}:${JSON.stringify(listing.publicProfile)}:${listing.draft?.savedAt ?? ""}`;
  return wrap(
    <EditorBody
      key={formKey}
      characterId={characterId}
      characterName={characterName}
      characterLastName={characterLastName}
      listing={listing}
      hasAssets={hasAssets}
      ownImages={ownImages}
      library={library}
      busy={busy}
      act={act}
      setError={setError}
    />,
  );
}

type Act = <T extends { ok: boolean }>(fn: () => Promise<T | { ok: false; error: string }>, done?: string | { text: string; link: ToastLink }, after?: (r: T) => void) => void;

function EditorBody({
  characterId,
  characterName,
  characterLastName,
  listing,
  hasAssets,
  ownImages,
  library,
  busy,
  act,
  setError,
}: {
  characterId: string;
  characterName: string;
  characterLastName: string | null;
  listing: EditorListing;
  hasAssets: boolean;
  ownImages: OwnImage[];
  library: LookLibrary;
  busy: boolean;
  act: Act;
  setError: (e: string | undefined) => void;
}) {
  const router = useRouter();
  // A live listing's saved-but-unpublished edits fill the form; shoppers still see listing.publicProfile.
  const pp = listing.draft?.publicProfile ?? listing.publicProfile;
  const savedName = listing.draft?.name ?? listing.name;
  // Her name is First name + optional Last name. A listing not on show yet takes her last name from her character.
  const [savedFirst, savedLast] = splitName(savedName);
  const [first, setFirst] = useState(savedFirst);
  const [last, setLast] = useState(
    !savedLast && listing.status === "draft" && characterLastName && savedFirst.toLowerCase() === characterName.trim().toLowerCase() ? characterLastName : savedLast,
  );
  const name = [first.trim(), last.trim()].filter(Boolean).join(" ");
  const [looks, setLooks] = useState<Looks>(pp.looks ?? {});
  const [price, setPrice] = useState(centsToDollars(listing.priceCents));
  const [tagline, setTagline] = useState(pp.tagline ?? "");
  const [bio, setBio] = useState(pp.bio ?? "");
  const [tags, setTags] = useState<string[]>(pp.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");
  // What her price is compared with for the small "-N% vs. other model sites" tag on her page. Empty: the default ($197).
  const [compare, setCompare] = useState(pp.compareCents ? centsToDollars(pp.compareCents) : "");

  const sold = listing.status === "sold";
  const live = listing.status === "available";
  const locked = busy || sold;
  const priceCents = dollarsToCents(price);
  const compareCents = compare.trim() ? dollarsToCents(compare) : null;
  const deal = priceCents !== null ? dealPercent(priceCents, compareFor(compareCents)) : null;

  const savedTags = pp.tags ?? [];
  const onShow = listing.status !== "draft";
  const savedLooks = pp.looks ?? {};
  const dirty =
    name !== savedName.trim().replace(/\s+/g, " ") ||
    JSON.stringify(looks) !== JSON.stringify(savedLooks) ||
    (priceCents ?? -1) !== listing.priceCents ||
    tagline !== (pp.tagline ?? "") ||
    bio !== (pp.bio ?? "") ||
    tags.length !== savedTags.length ||
    tags.some((t, i) => t !== savedTags[i]) ||
    compareCents !== (pp.compareCents ?? null);

  // Publishing uses what is SAVED, so the button asks for a save first when there are unsaved edits.
  const blockers = publishBlockers({ hasAssets, name: listing.name, priceCents: listing.priceCents, previewCount: listing.previews.length });
  if (dirty && !blockers.length) blockers.push("Save your changes first.");
  const canPublish = !sold && !listing.holdActive && !blockers.length && !busy;

  function publish() {
    // A first publish puts her in front of every shopper, so it asks first; leaving without it keeps her a regular character.
    if (!live && !window.confirm(`Publish ${listing.name || "her"} to the marketplace for ${centsToDollars(listing.priceCents) ? "$" + centsToDollars(listing.priceCents) : "her price"}? Shoppers will see her small watermarked pictures and profile right away.`)) return;
    setPreviewing(false);
    // Once she's on show, go straight to her public page (her readable address when she has one).
    act(
      () => publishListing(listing.id),
      live ? "Listing updated" : "Published to the marketplace",
      (r) => router.push(listingPath({ id: listing.id, slug: (r as { slug?: string | null }).slug ?? null })),
    );
  }

  // "Preview listing": her page as shoppers will see it, from what's in the form now (saved or not).
  const [previewing, setPreviewing] = useState(false);
  function previewListing(): { listing: PublicListing; path: string } {
    const savedSlug = listing.path.split("/").pop() ?? "";
    const path = slugFitsName(savedSlug, name || "model") ? listing.path : `/marketplace/${slugify(name)}`;
    return {
      path,
      listing: {
        id: listing.id,
        slug: path.split("/").pop() ?? null,
        name: name || characterName,
        priceCents: priceCents ?? listing.priceCents,
        status: listing.status,
        state: "available",
        holdActive: false,
        publishedAt: null,
        soldAt: null,
        tagline,
        bio,
        tags,
        looks,
        images: listing.previews.map((x) => ({ id: x.id, url: x.url })),
        avatar: listing.avatar?.url ?? null,
        video: listing.video,
        videoSpeed: listing.videoSpeed,
        compareCents: compareFor(compareCents),
        references: {
          total: ownImages.filter((x) => x.which.startsWith("reference:")).length,
          shown: listing.previews.filter((x) => x.source?.startsWith("reference:")).length,
        },
      },
    };
  }

  function addTag() {
    const t = tagDraft.trim().replace(/,+$/, "").slice(0, 24);
    setTagDraft("");
    if (!t || tags.length >= 8 || tags.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    setTags([...tags, t]);
  }

  function savePrice() {
    if (priceCents === null) return setError("Enter the price in dollars, like 29.00.");
    act(() => updateListingPrice(listing.id, priceCents), "Price saved");
  }

  function saveDetails() {
    if (priceCents === null) return setError("Enter the price in dollars, like 29.00.");
    if (compare.trim() && compareCents === null) return setError("Enter what other sites charge in dollars, like 249, or leave it empty.");
    act(() => updateListingDetails(listing.id, { name, priceCents, publicProfile: { tagline, bio, tags, looks, compareCents } }), onShow ? "Draft saved. Shoppers still see her live page." : "Draft saved");
  }

  // The AI reviews listing previews and her profile and writes an "AI ..." tagline and a short bio; the fields fill, nothing is saved yet.
  const [filling, setFilling] = useState(false);
  async function fillFromProfile() {
    setFilling(true);
    setError(undefined);
    try {
      const r = await suggestListingCopy(listing.id);
      if (!r.ok) return setError(r.error);
      setTagline(r.tagline);
      setBio(r.bio);
      setFirst(characterName);
      setLast(characterLastName ?? "");
    } catch {
      setError("Couldn't write a tagline and bio. Try again.");
    } finally {
      setFilling(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${STATUS[listing.status].tone}`}>{STATUS[listing.status].label}</span>
        {listing.draft && <span className="rounded-full bg-brand-500/15 px-2.5 py-1 text-xs font-semibold text-brand-300 ring-1 ring-brand-500/30">Unpublished changes</span>}
        {/* Delist / Relist right by the status. The price already has its own field below, so the inline editor is off here. */}
        {(live || listing.status === "reserved" || listing.status === "delisted") && (
          <AdminListingControls
            listingId={listing.id}
            status={listing.status}
            priceCents={listing.priceCents}
            holdActive={listing.holdActive}
            name={listing.name}
            showPrice={false}
          />
        )}
      </div>
      {/* Listed, mid-checkout or sold: she's out of the admin's tool menus; this opens one with her picked. */}
      {(live || listing.status === "reserved" || sold) && <PromptWithHer characterId={characterId} />}
      {listing.status === "delisted" && (
        <p className="text-xs text-neutral-400">She's off the marketplace and back on your Characters page. Press Relist to put her back, or Update listing below to refresh her copy first.</p>
      )}

      {sold && (
        <p className="rounded-md border border-neutral-700 p-3 text-sm text-neutral-300">
          Sold. This persona belongs to its buyer, so nothing here can be changed.
        </p>
      )}
      {!hasAssets && !sold && (
        <p className="rounded-md border border-amber-700 p-3 text-sm text-amber-300">
          To list her, add a face sheet, body sheet or reference photo to this character first.
        </p>
      )}

      {/* Wide screens: price and what shoppers read on the left, the pictures on the right. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
      <div className="grid min-w-0 gap-5">
      <div className="grid gap-1.5">
        <Label htmlFor="listing-price">Price</Label>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-44">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-neutral-400">$</span>
            <Input id="listing-price" inputMode="decimal" className="h-11 pl-7" value={price} disabled={locked} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <Button type="button" variant="secondary" className="h-11" disabled={locked || priceCents === null || priceCents === listing.priceCents} onClick={savePrice}>
            Save price
          </Button>
        </div>
        <p className="text-xs text-neutral-500">Applies only while unsold. Someone mid-checkout keeps the price they saw.</p>
        {listing.status === "reserved" && (
          <p className="text-xs text-amber-300">Someone is checking out right now. They will still pay the price they saw; a new price applies to everyone else.</p>
        )}
      </div>

      <fieldset disabled={locked} className="grid min-w-0 gap-3 border-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">What shoppers see</h3>
          <Button type="button" size="sm" variant="outline" onClick={fillFromProfile} disabled={filling}>{filling ? "Writing..." : "Fill from her profile"}</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="listing-name">First name</Label>
            <Input id="listing-name" className="h-11" value={first} maxLength={40} onChange={(e) => setFirst(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="listing-last-name">
              Last name <span className="font-normal text-neutral-500">(optional)</span>
            </Label>
            <Input id="listing-last-name" className="h-11" value={last} maxLength={60} autoComplete="off" onChange={(e) => setLast(e.target.value)} />
          </div>
        </div>
        <ListingAvatarPicker listingId={listing.id} avatar={listing.avatar} characterPhoto={ownImages.find((x) => x.which === "profile_photo")?.url ?? null} disabled={locked} />
        <div className="grid gap-1.5">
          <Label htmlFor="listing-tagline">Tagline</Label>
          <Input id="listing-tagline" className="h-11" value={tagline} maxLength={120} placeholder="One short line that sells her" onChange={(e) => setTagline(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-bio">Bio</Label>
          <Textarea id="listing-bio" rows={4} value={bio} maxLength={1200} placeholder="A few sentences about her look and personality" onChange={(e) => setBio(e.target.value)} />
          <span className="text-right text-xs text-neutral-500">{bio.length}/1200</span>
        </div>
        <LookPicker library={library} value={looks} onChange={setLooks} disabled={locked} />
        <div className="grid gap-1.5">
          <Label htmlFor="listing-tags">Other tags</Label>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-neutral-800 py-1 pl-3 pr-1 text-xs text-neutral-200">
                {t}
                <button type="button" aria-label={`Remove tag ${t}`} className="flex h-6 w-6 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-700 hover:text-white" onClick={() => setTags(tags.filter((x) => x !== t))}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <Input
            id="listing-tags"
            className="h-11"
            value={tagDraft}
            placeholder={tags.length >= 8 ? "That's the most tags (8)" : "Type a tag and press Enter"}
            disabled={tags.length >= 8}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              }
            }}
            onBlur={addTag}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-compare">Compare her price with</Label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-32">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-neutral-400">$</span>
              <Input id="listing-compare" inputMode="decimal" className="h-11 pl-7" value={compare} placeholder={centsToDollars(DEFAULT_COMPARE_CENTS).replace(/\.00$/, "")} onChange={(e) => setCompare(e.target.value)} />
            </div>
            {deal !== null ? (
              <DealTag percent={deal} />
            ) : (
              <span className="text-xs text-neutral-500">No tag: her price needs to be at least 5% lower.</span>
            )}
          </div>
          <p className="text-xs text-neutral-500">Shown beside her tagline. Leave empty to compare with {"$" + centsToDollars(DEFAULT_COMPARE_CENTS).replace(/\.00$/, "")}, the lowest price of a model on Famebase.</p>
        </div>
        <Button type="button" variant="secondary" className="h-11 max-sm:w-full sm:w-fit" disabled={!dirty || busy} onClick={saveDetails}>
          {busy ? "Saving..." : "Save draft"}
        </Button>
      </fieldset>

      <CountsEditor listingId={listing.id} busy={busy} act={act} setError={setError} />

      </div>
      <div className="min-w-0">
        <PreviewPicker listing={listing} ownImages={ownImages} locked={locked} busy={busy} act={act} setError={setError} />
        <VideoPicker listing={listing} locked={locked} setError={setError} />
      </div>
      </div>

      {!sold && (
        <div className="grid gap-2 border-t border-neutral-800 pt-4">
          {listing.draft && (
            <div className="flex items-start gap-2.5 rounded-xl border border-brand-500/35 bg-brand-500/[0.07] p-3.5">
              <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-400" />
              <div className="grid gap-0.5">
                <span className="text-sm font-semibold text-neutral-100">Draft saved {savedAgo(listing.draft.savedAt)}</span>
                <span className="text-xs text-neutral-400">Shoppers still see her live page. Your changes go public when you press Update listing.</span>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button className="h-11 max-sm:w-full sm:w-fit" disabled={!canPublish} onClick={publish}>
              {busy ? "Working..." : live ? "Update listing" : "Publish to marketplace"}
            </Button>
            <Button type="button" variant="outline" className="h-11 gap-2 max-sm:w-full sm:w-fit" onClick={() => setPreviewing(true)}>
              <PreviewEyeIcon />
              Preview listing
            </Button>
          </div>
          {previewing && (() => {
            const pv = previewListing();
            return (
              <ListingPreviewDialog
                listing={pv.listing}
                path={pv.path}
                publishLabel={live ? "Update listing" : "Publish to marketplace"}
                canPublish={canPublish}
                publishHint={listing.holdActive ? "Someone is checking out right now." : blockers[0]}
                onPublish={publish}
                onClose={() => setPreviewing(false)}
              />
            );
          })()}
          {listing.draft && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 text-neutral-300 max-sm:w-full sm:w-fit"
              disabled={busy}
              onClick={() => {
                if (!window.confirm("Discard your unpublished changes? Her live page stays as it is.")) return;
                act(() => discardListingChanges(listing.id), "Changes discarded");
              }}
            >
              Discard changes
            </Button>
          )}
          {listing.status === "draft" && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 text-neutral-300 max-sm:w-full sm:w-fit"
              disabled={busy}
              onClick={() => {
                if (!window.confirm("Discard this draft? She goes back to being a regular character and the listing's pictures are removed. Nothing has been published.")) return;
                act(() => discardDraft(listing.id), "Draft discarded", () => {
                  window.location.href = window.location.pathname;
                });
              }}
            >
              Discard draft
            </Button>
          )}
          {listing.holdActive && <p className="text-xs text-amber-300">You can update the listing once the checkout finishes or times out.</p>}
          {!canPublish && !listing.holdActive && blockers.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-neutral-400">
              {blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          )}
          <p className="text-xs text-neutral-500">
            {live ? "Updating takes a fresh copy of her current pictures and profile for the buyer." : "Publishing saves a private copy of her full-size pictures and profile for whoever buys her."}
          </p>
        </div>
      )}
    </>
  );
}

/**
 * Admins set the Views and Likes her page shows. Saved at once (not part of the draft); new real views and hearts keep
 * adding on top. Needs migration 0046.
 */
function CountsEditor({ listingId, busy, act, setError }: { listingId: string; busy: boolean; act: Act; setError: (e: string | undefined) => void }) {
  const [saved, setSaved] = useState<{ views: number; likes: number } | null>(null);
  const [views, setViews] = useState("");
  const [likes, setLikes] = useState("");
  useEffect(() => {
    void getListingCounts(listingId).then((r) => {
      if (!r.ok) return;
      setSaved({ views: r.views, likes: r.likes });
      setViews(String(r.views));
      setLikes(String(r.likes));
    });
  }, [listingId]);
  const num = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
  const dirty = saved !== null && (num(views) !== saved.views || num(likes) !== saved.likes);
  function save() {
    const v = num(views);
    const l = num(likes);
    if (v === null || l === null) return setError("Enter whole numbers for views and likes, 0 or more.");
    act(() => setListingCounts(listingId, v, l), "Views and likes saved", (r) => setSaved({ views: r.views, likes: r.likes }));
  }
  return (
    <fieldset className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="listing-views">Views</Label>
          <Input id="listing-views" inputMode="numeric" className="h-11 w-32" value={views} disabled={saved === null} onChange={(e) => setViews(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-likes">Likes</Label>
          <Input id="listing-likes" inputMode="numeric" className="h-11 w-32" value={likes} disabled={saved === null} onChange={(e) => setLikes(e.target.value)} />
        </div>
        <Button type="button" variant="secondary" className="h-11" disabled={!dirty || busy} onClick={save}>
          Save counts
        </Button>
      </div>
      <p className="text-xs text-neutral-500">What her page shows now. Saving goes live at once; new views and likes keep adding on top.</p>
    </fieldset>
  );
}

function PreviewPicker({
  listing,
  ownImages,
  locked,
  busy,
  act,
  setError,
}: {
  listing: EditorListing;
  ownImages: OwnImage[];
  locked: boolean;
  busy: boolean;
  act: Act;
  setError: (e: string | undefined) => void;
}) {
  // The pictures live here, changed at once on a tap; only the picture that changed talks to the server, so the others
  // never reload. A picture being added shows as "Adding..." (its thumbnail), a removed one fades out straight away.
  const [items, setItems] = useState<PreviewItem[]>(() => listing.previews.map((p) => ({ ...p, state: "ready" as const })));
  // When the page's data changes (publish, another tab), take the server's list but keep links already loaded.
  const serverKey = listing.previews.map((p) => p.id).join(",");
  useEffect(() => {
    setItems((now) => {
      const loaded = new Map(now.filter((x) => x.state === "ready").map((x) => [x.id, x.url]));
      const pending = now.filter((x) => x.state === "adding");
      return [...listing.previews.map((p) => ({ id: p.id, url: loaded.get(p.id) ?? p.url, source: p.source, state: "ready" as const })), ...pending];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);
  const live = items.filter((x) => x.state !== "removing");
  const full = live.length >= MAX_PREVIEWS;
  const router = useRouter();
  // Adds run one after another, so two quick taps can't both take the same place.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const input = useRef<HTMLInputElement>(null);

  function add(thumb: string, source: string | null, run: () => Promise<{ ok: true; imageId: string; url: string } | { ok: false; error: string }>) {
    if (full) return setError(`A listing can have up to ${MAX_PREVIEWS} preview pictures.`);
    setError(undefined);
    const temp = `adding-${Math.random().toString(36).slice(2)}`;
    setItems((now) => [...now, { id: temp, url: thumb, source, state: "adding" }]);
    queue.current = queue.current.then(async () => {
      const r = await run().catch(() => ({ ok: false as const, error: "Couldn't add that picture. Try again." }));
      if (!r.ok) {
        setItems((now) => now.filter((x) => x.id !== temp));
        return setError(r.error);
      }
      setItems((now) => now.map((x) => (x.id === temp ? { id: r.imageId, url: r.url || thumb, source, state: "ready" } : x)));
      router.refresh(); // in the background: publish checks and the count elsewhere catch up
    });
  }

  function remove(id: string) {
    setError(undefined);
    setItems((now) => now.map((x) => (x.id === id ? { ...x, state: "removing" } : x)));
    void removePreview(id).then(
      (r) => {
        if (r.ok) {
          setItems((now) => now.filter((x) => x.id !== id));
          router.refresh();
        } else {
          setItems((now) => now.map((x) => (x.id === id ? { ...x, state: "ready" } : x)));
          setError(r.error);
        }
      },
      () => {
        setItems((now) => now.map((x) => (x.id === id ? { ...x, state: "ready" } : x)));
        setError("Couldn't remove that picture. Try again.");
      },
    );
  }

  const box = useRef<HTMLDivElement>(null);
  usePasteTarget(box, (f) => upload(f), busy);
  function upload(files: FileList | File[] | null) {
    const file = files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setError("Use a JPEG, PNG or WebP image.");
    if (file.size > MAX_PREVIEW_UPLOAD_BYTES) return setError("That image is over 15 MB.");
    const fd = new FormData();
    fd.set("file", file);
    const thumb = URL.createObjectURL(file);
    add(thumb, null, () => addPreviewUpload(listing.id, fd));
    if (input.current) input.current.value = "";
  }

  function move(i: number, by: -1 | 1) {
    const ready = items.filter((x) => x.state === "ready");
    const next = [...ready];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    saveOrder(next);
  }

  function saveOrder(next: PreviewItem[]) {
    const before = items;
    setItems([...next, ...items.filter((x) => x.state !== "ready")]);
    void reorderPreviews(listing.id, next.map((x) => x.id)).then(
      (r) => {
        if (!r.ok) {
          setItems(before);
          setError(r.error);
        }
      },
      () => setItems(before),
    );
  }
  const readyCount = items.filter((x) => x.state === "ready").length;
  // Which of her pictures are on the listing (or on their way there), so her grid can tick them.
  const bySource = new Map(items.filter((x) => x.source && x.state !== "removing").map((x) => [x.source!, x]));
  const shownCount = live.length;
  const refTotal = ownImages.filter((x) => x.which.startsWith("reference:")).length;
  const hidden = ownImages.filter((x) => !bySource.has(x.which)).length;

  function toggle(img: OwnImage) {
    const on = bySource.get(img.which);
    if (on) {
      if (on.state === "ready") remove(on.id);
      return;
    }
    add(img.url, img.which, () => addPreviewFromCharacter(listing.id, img.which));
  }

  // Desktop: drag a shown picture onto another to move it there. Phones (and keyboards) use the arrows.
  const dragFrom = useRef<number | null>(null);
  function drop(to: number) {
    const from = dragFrom.current;
    dragFrom.current = null;
    if (from === null || from === to) return;
    const ready = items.filter((x) => x.state === "ready");
    const next = [...ready];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    saveOrder(next);
  }

  return (
    <div className="grid gap-4">
      <div>
        <h3 className="text-sm font-semibold">Pictures on her listing</h3>
        <p className="text-xs text-neutral-500">
          Pick what shoppers see. Everything you don't pick stays private and only goes to the person who buys her.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_1.25fr]">
        <div className="rounded-xl border border-brand-500/40 bg-brand-500/10 px-4 py-3">
          <p className="font-display text-lg font-bold text-neutral-50">
            {shownCount} {shownCount === 1 ? "photo" : "photos"}
            {listing.video ? " + 1 video" : ""}
          </p>
          <p className="text-xs text-neutral-400">on her listing, as small watermarked copies</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3">
          <p className="flex items-center gap-2 font-display text-lg font-bold text-neutral-50">
            <LockIcon className="h-4 w-4 text-neutral-400" /> Buyer gets everything
          </p>
          <p className="text-xs text-neutral-400">
            {refTotal > 0 ? `All ${refTotal} reference ${refTotal === 1 ? "photo" : "photos"} full size, ` : ""}face and body sheets, profile photo and her full
            written profile
          </p>
        </div>
      </div>

      {items.length > 0 && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
            <span className="font-medium text-neutral-300">On her listing, in order</span>
            <span className="text-neutral-500">
              <span className="max-sm:hidden">Drag to reorder. </span>The first is the cover.
            </span>
          </div>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {items.map((p, i) => (
              <li
                key={p.id}
                draggable={!locked && p.state === "ready"}
                onDragStart={() => (dragFrom.current = i)}
                onDragOver={(e) => p.state === "ready" && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  drop(i);
                }}
                className={cn("relative min-w-0 transition-opacity duration-300", p.state === "removing" && "pointer-events-none opacity-30")}
              >
                <div className="relative overflow-hidden rounded-xl border-2 border-brand-500 shadow-[0_10px_24px_-12px_rgb(232_38_94/0.7)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Listing picture ${i + 1}`} draggable={false} className={cn("aspect-[3/4] w-full object-cover object-top", p.state === "adding" && "opacity-40 blur-[1px]")} />
                  {p.state === "adding" && (
                    <span role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-white">
                      <Spinner className="h-5 w-5" />
                      Adding...
                    </span>
                  )}
                  <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-extrabold text-white shadow">{i + 1}</span>
                  {!locked && p.state === "ready" && (
                    <button type="button" aria-label={`Take picture ${i + 1} off her listing`} className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-neutral-950/80 text-base text-white ring-1 ring-white/15 hover:bg-red-600" onClick={() => remove(p.id)}>
                      ×
                    </button>
                  )}
                </div>
                <p className="mt-1 truncate text-center text-[11px] text-neutral-400">
                  {i === 0 ? <span className="font-semibold text-brand-300">Cover</span> : labelFor(p.source, ownImages).replace("Reference ", "Ref ")}
                </p>
                {!locked && p.state === "ready" && readyCount > 1 && (
                  <div className="mt-1 flex gap-1">
                    <Button type="button" size="sm" variant="secondary" className="h-8 min-w-0 flex-1 px-0" disabled={i === 0} aria-label={`Move picture ${i + 1} earlier`} onClick={() => move(i, -1)}>←</Button>
                    <Button type="button" size="sm" variant="secondary" className="h-8 min-w-0 flex-1 px-0" disabled={i >= readyCount - 1} aria-label={`Move picture ${i + 1} later`} onClick={() => move(i, 1)}>→</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {ownImages.length > 0 && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
            <span className="font-medium text-neutral-300">All her pictures</span>
            <span className="text-neutral-500">Tap to show or hide · {hidden} buyer only</span>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
            {ownImages.map((img) => {
              const on = bySource.get(img.which);
              const pos = on ? items.indexOf(on) : -1;
              return (
                <li key={img.which}>
                  <button
                    type="button"
                    aria-pressed={!!on}
                    aria-label={on ? `${img.label}: on her listing. Tap to hide it` : `${img.label}: buyer only. Tap to show it on her listing`}
                    disabled={locked || on?.state === "adding" || (!on && full)}
                    onClick={() => toggle(img)}
                    className={cn(
                      "relative block aspect-[3/4] w-full overflow-hidden rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 disabled:cursor-not-allowed",
                      on ? "border-brand-500 ring-2 ring-brand-500" : "border-neutral-800 hover:border-neutral-600",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className={cn("h-full w-full object-cover object-top transition", !on && "brightness-[0.55] saturate-[0.7]")} />
                    {on && pos >= 0 && (
                      <span className="absolute left-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-500 px-1.5 text-xs font-extrabold text-white shadow">{pos + 1}</span>
                    )}
                    <span className={cn("absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2", on ? "border-brand-500 bg-brand-500" : "border-white/80 bg-black/40")}>
                      {on && <CheckIcon className="h-3.5 w-3.5 text-white" />}
                    </span>
                    <span className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 to-transparent px-2 pb-1.5 pt-5 text-[11px] text-neutral-200">
                      <span className="truncate">{img.label.replace("Reference ", "Ref ")}</span>
                      {on ? <span className="shrink-0 font-bold text-brand-300">Shown</span> : <LockIcon className="h-3.5 w-3.5 shrink-0" />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {full && !locked && <p className="text-xs text-neutral-400">That's the most pictures ({MAX_PREVIEWS}). Take one off to show another.</p>}
        </div>
      )}

      {!locked && !full && (
        <div
          ref={box}
          className="dropzone flex flex-col items-center gap-2 p-3 text-center sm:flex-row sm:text-left"
          tabIndex={0}
          onPaste={(e) => upload(clipboardImages(e.clipboardData))}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            upload(e.dataTransfer.files);
          }}
        >
          <UploadIcon className="h-5 w-5 shrink-0 text-neutral-400" />
          <p className="flex-1 text-xs text-neutral-400">Or add a picture that isn't one of hers: drop it here, paste it, or choose a file (JPEG, PNG or WebP, up to 15 MB).</p>
          <Button type="button" variant="secondary" className="h-10 max-sm:w-full" onClick={() => input.current?.click()}>
            Upload a picture
          </Button>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files)} />
        </div>
      )}
      <p className="flex items-start gap-2 text-xs text-neutral-500">
        <LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Pictures you don't pick are never sent to shoppers, not even blurred. Only the buyer can open them, after paying.
      </p>
    </div>
  );
}

/** "Reference 3", "Face sheet", or "Upload" for a picture that isn't one of hers. */
function labelFor(source: string | null, ownImages: OwnImage[]): string {
  if (!source) return "Upload";
  return ownImages.find((x) => x.which === source)?.label ?? (source.startsWith("reference:") ? `Reference ${Number(source.split(":")[1]) + 1}` : "Her picture");
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("fill-none stroke-current", className)} strokeWidth="2" strokeLinecap="round">
      <rect x="4" y="9" width="12" height="8.5" rx="2" />
      <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("fill-none stroke-current", className)} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

function videoSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (fn: () => void) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error("unreadable"))), 15000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(() => resolve(v.duration));
    v.onerror = () => done(() => reject(new Error("unreadable")));
    v.src = url;
  });
}

/**
 * Her one optional preview video. It plays silent and looping as the first slide on her marketplace page (never on the
 * grid cards). The file goes straight from the browser to storage, then the listing points at it. Without one, her
 * page is pictures only, exactly as before.
 */
function VideoPicker({ listing, locked, setError }: { listing: EditorListing; locked: boolean; setError: (e: string | undefined) => void }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(listing.video);
  const [working, setWorking] = useState<"" | "uploading" | "removing" | "saving">("");
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(listing.videoSpeed);
  const saved = useRef(listing.videoSpeed);
  const [message, setMessage] = useState("");

  useEffect(() => setUrl(listing.video), [listing.video]);
  useEffect(() => {
    saved.current = listing.videoSpeed;
    setSpeed(listing.videoSpeed);
  }, [listing.id, listing.videoSpeed]);

  useEffect(() => {
    if (player.current) {
      player.current.defaultPlaybackRate = speed;
      player.current.playbackRate = speed;
    }
  }, [speed, url]);

  // Native change fires on release, while React's onChange previews every movement.
  useEffect(() => {
    const range = slider.current;
    if (!range || locked) return;
    async function commit() {
      if (!range || range.valueAsNumber === saved.current) return;
      const next = range.valueAsNumber;
      setWorking("saving");
      setMessage("Saving…");
      try {
        const result = await setPreviewVideoSpeed(listing.id, next);
        if (!result.ok) {
          setSpeed(saved.current);
          setMessage(result.error);
          return;
        }
        saved.current = next;
        setMessage("Saved");
      } catch {
        setSpeed(saved.current);
        setMessage("Couldn't save speed. Try again.");
      } finally {
        setWorking("");
      }
    }
    range.addEventListener("change", commit);
    return () => range.removeEventListener("change", commit);
  }, [listing.id, locked, url]);

  async function upload(files: FileList | null) {
    const file = files?.[0];
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(undefined);
    if (!isVideoType(file.type)) return setError("Use an MP4, WebM or MOV video.");
    if (file.size > MAX_VIDEO_BYTES) return setError("That video is over 50 MB.");
    let seconds: number;
    try {
      seconds = await videoSeconds(file);
    } catch {
      return setError("This video can't play in a browser. Export it as an MP4 (H.264) and try again.");
    }
    if (seconds > MAX_VIDEO_SECONDS + 0.5) return setError(`Keep the preview video to ${MAX_VIDEO_SECONDS} seconds or less (this one is ${Math.round(seconds)}).`);
    setWorking("uploading");
    try {
      const ticket = await requestPreviewVideoUpload(listing.id, file.type, file.size);
      if (!ticket.ok) return setError(ticket.error);
      const { error } = await createBrowserSupabase().storage.from(VIDEO_BUCKET).uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
      if (error) return setError("The upload didn't finish. Try again.");
      const r = await setPreviewVideo(listing.id, ticket.path);
      if (!r.ok) return setError(r.error);
      saved.current = 1;
      setSpeed(1);
      setMessage("");
      setUrl(r.url);
      router.refresh();
    } catch {
      setError("The upload didn't finish. Try again.");
    } finally {
      setWorking("");
    }
  }

  async function remove() {
    if (!window.confirm("Remove her preview video? Her page goes back to pictures only.")) return;
    setError(undefined);
    setWorking("removing");
    try {
      const r = await removePreviewVideo(listing.id);
      if (!r.ok) return setError(r.error);
      setUrl(null);
      router.refresh();
    } catch {
      setError("Couldn't remove the video. Try again.");
    } finally {
      setWorking("");
    }
  }

  return (
    <div className="mt-5 grid gap-3 border-t border-neutral-800 pt-4">
      <div>
        <h3 className="text-sm font-semibold">Preview video (optional)</h3>
        <p className="text-xs text-neutral-500">
          One short clip, up to {MAX_VIDEO_SECONDS} seconds. It plays silently on a loop as the first slide on her marketplace page, and shoppers tap
          to pause it. It isn't watermarked and doesn't show on the marketplace cards.
        </p>
      </div>
      {url && (
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative w-36 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900">
            <video ref={player} onPlay={() => setPaused(false)} onPause={() => setPaused(true)} src={url} muted loop autoPlay playsInline className={cn("aspect-[3/4] w-full object-cover", working === "removing" && "opacity-30")} aria-label="Her preview video" />
            <button
              type="button"
              aria-label={paused ? "Play preview" : "Pause preview"}
              className="absolute top-2 left-2 h-9 w-9 rounded-full bg-neutral-950/70 text-white ring-1 ring-white/10"
              onClick={() => {
                const v = player.current;
                if (v?.paused) void v.play().catch(() => setPaused(true));
                else v?.pause();
              }}
            >
              {paused ? "▶" : "Ⅱ"}
            </button>
            {!locked && working !== "removing" && (
              <button type="button" aria-label="Remove the preview video" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-950/80 text-lg text-white ring-1 ring-white/10 hover:bg-red-600" onClick={() => void remove()} disabled={!!working}>
                ×
              </button>
            )}
          </div>
          {!locked && (
            <div className="min-w-0 flex-1 basis-48">
              <label className="flex items-center justify-between text-sm font-semibold" htmlFor="preview-speed">
                Playback speed
                <span className="text-brand-400 tabular-nums">{speed.toFixed(2)}×</span>
              </label>
              <input
                ref={slider}
                id="preview-speed"
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={speed}
                aria-valuetext={speed + " times"}
                disabled={!!working}
                className="block h-10 w-full cursor-pointer accent-brand-500"
                onChange={(event) => {
                  setSpeed(event.currentTarget.valueAsNumber);
                  setMessage("");
                }}
              />
              <div className="flex justify-between text-xs text-neutral-300"><span>1×</span><span>3×</span></div>
              <p className="mt-2 text-xs text-neutral-400">Viewers will see this video at the selected speed.</p>
              <p role="status" className="min-h-5 text-xs text-neutral-300">{message}</p>
            </div>
          )}
        </div>
      )}
      {!locked && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" className="h-11 max-sm:w-full" disabled={!!working} onClick={() => input.current?.click()}>
            {working === "uploading" ? (
              <span className="flex items-center gap-2">
                <Spinner className="h-4 w-4" />
                Uploading...
              </span>
            ) : url ? (
              "Replace video"
            ) : (
              "Upload a video"
            )}
          </Button>
          <span className="text-xs text-neutral-500">MP4, WebM or MOV, up to 50 MB.</span>
          <input ref={input} type="file" accept={Object.keys(VIDEO_TYPES).join(",")} className="hidden" onChange={(e) => void upload(e.target.files)} />
        </div>
      )}
    </div>
  );
}

/** One preview picture in the editor: on the listing ("ready"), on its way ("adding"), or being taken off ("removing"). */
interface PreviewItem {
  id: string;
  url: string;
  /** Which of her pictures it was made from ("reference:2"), or null for an upload. */
  source: string | null;
  state: "ready" | "adding" | "removing";
}
