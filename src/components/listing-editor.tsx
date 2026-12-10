"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AdminListingControls } from "@/components/admin-listing-controls";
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
  removePreview,
  removePreviewVideo,
  reorderPreviews,
  requestPreviewVideoUpload,
  setPreviewVideo,
  updateListingDetails,
  updateListingPrice,
  suggestListingCopy,
} from "@/app/(app)/characters/[id]/listing-actions";
import type { EditorListing } from "@/lib/marketplace/admin-data";
import {
  MAX_PREVIEWS,
  MAX_PREVIEW_UPLOAD_BYTES,
  MAX_VIDEO_BYTES,
  MAX_VIDEO_SECONDS,
  VIDEO_BUCKET,
  VIDEO_TYPES,
  centsToDollars,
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
  listing,
  hasAssets,
  ownImages,
}: {
  characterId: string;
  characterName: string;
  listing: EditorListing | null;
  hasAssets: boolean;
  ownImages: OwnImage[];
}) {
  const router = useRouter();
  const { toast, show } = useToast();
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  /** Runs a server action, shows its error or a toast, and reloads the page data. */
  function act<T extends { ok: boolean }>(fn: () => Promise<T | { ok: false; error: string }>, done?: string | { text: string; link: ToastLink }, after?: () => void) {
    setError(undefined);
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) setError((r as { error: string }).error);
      else {
        if (typeof done === "string") show(done);
        else if (done) show(done.text, done.link);
        after?.();
        router.refresh();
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
  const formKey = `${listing.id}:${listing.status}:${listing.priceCents}:${listing.name}:${JSON.stringify(listing.publicProfile)}`;
  return wrap(
    <EditorBody
      key={formKey}
      characterId={characterId}
      listing={listing}
      hasAssets={hasAssets}
      ownImages={ownImages}
      busy={busy}
      act={act}
      setError={setError}
    />,
  );
}

type Act = <T extends { ok: boolean }>(fn: () => Promise<T | { ok: false; error: string }>, done?: string | { text: string; link: ToastLink }, after?: () => void) => void;

function EditorBody({
  characterId,
  listing,
  hasAssets,
  ownImages,
  busy,
  act,
  setError,
}: {
  characterId: string;
  listing: EditorListing;
  hasAssets: boolean;
  ownImages: OwnImage[];
  busy: boolean;
  act: Act;
  setError: (e: string | undefined) => void;
}) {
  const pp = listing.publicProfile;
  const [name, setName] = useState(listing.name);
  const [price, setPrice] = useState(centsToDollars(listing.priceCents));
  const [tagline, setTagline] = useState(pp.tagline ?? "");
  const [bio, setBio] = useState(pp.bio ?? "");
  const [tags, setTags] = useState<string[]>(pp.tags ?? []);
  const [tagDraft, setTagDraft] = useState("");

  const sold = listing.status === "sold";
  const live = listing.status === "available";
  const locked = busy || sold;
  const priceCents = dollarsToCents(price);

  const savedTags = pp.tags ?? [];
  const dirty =
    name !== listing.name ||
    (priceCents ?? -1) !== listing.priceCents ||
    tagline !== (pp.tagline ?? "") ||
    bio !== (pp.bio ?? "") ||
    tags.length !== savedTags.length ||
    tags.some((t, i) => t !== savedTags[i]);

  // Publishing uses what is SAVED, so the button asks for a save first when there are unsaved edits.
  const blockers = publishBlockers({ hasAssets, name: listing.name, priceCents: listing.priceCents, previewCount: listing.previews.length });
  if (dirty && !blockers.length) blockers.push("Save your changes first.");
  const canPublish = !sold && !listing.holdActive && !blockers.length && !busy;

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
    act(() => updateListingDetails(listing.id, { name, priceCents, publicProfile: { tagline, bio, tags } }), "Saved");
  }

  // The AI reads her header and writes an "AI ..." tagline and a short bio; the fields fill, nothing is saved yet.
  const [filling, setFilling] = useState(false);
  async function fillFromProfile() {
    setFilling(true);
    setError(undefined);
    try {
      const r = await suggestListingCopy(characterId);
      if (!r.ok) return setError(r.error);
      setTagline(r.tagline);
      setBio(r.bio);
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
        <div className="grid gap-1.5">
          <Label htmlFor="listing-name">Name</Label>
          <Input id="listing-name" className="h-11" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-tagline">Tagline</Label>
          <Input id="listing-tagline" className="h-11" value={tagline} maxLength={120} placeholder="One short line that sells her" onChange={(e) => setTagline(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-bio">Bio</Label>
          <Textarea id="listing-bio" rows={4} value={bio} maxLength={1200} placeholder="A few sentences about her look and personality" onChange={(e) => setBio(e.target.value)} />
          <span className="text-right text-xs text-neutral-500">{bio.length}/1200</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="listing-tags">Tags</Label>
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
        <Button type="button" variant="secondary" className="h-11 max-sm:w-full sm:w-fit" disabled={!dirty || busy} onClick={saveDetails}>
          {busy ? "Saving..." : "Save changes"}
        </Button>
      </fieldset>

      </div>
      <div className="min-w-0">
        <PreviewPicker listing={listing} ownImages={ownImages} locked={locked} busy={busy} act={act} setError={setError} />
        <VideoPicker listing={listing} locked={locked} setError={setError} />
      </div>
      </div>

      {!sold && (
        <div className="grid gap-2 border-t border-neutral-800 pt-4">
          <Button
            className="h-11 max-sm:w-full sm:w-fit"
            disabled={!canPublish}
            onClick={() => {
              // A first publish puts her in front of every shopper, so it asks first; leaving without it keeps her a regular character.
              if (!live && !window.confirm(`Publish ${listing.name || "her"} to the marketplace for ${centsToDollars(listing.priceCents) ? "$" + centsToDollars(listing.priceCents) : "her price"}? Shoppers will see her small watermarked pictures and profile right away.`)) return;
              act(() => publishListing(listing.id), { text: live ? "Listing updated" : "Published to the marketplace", link: { href: `/marketplace/${listing.id}`, label: "View her page" } });
            }}
          >
            {busy ? "Working..." : live ? "Update listing" : "Publish to marketplace"}
          </Button>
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
      return [...listing.previews.map((p) => ({ id: p.id, url: loaded.get(p.id) ?? p.url, state: "ready" as const })), ...pending];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);
  const live = items.filter((x) => x.state !== "removing");
  const full = live.length >= MAX_PREVIEWS;
  const router = useRouter();
  // Adds run one after another, so two quick taps can't both take the same place.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const input = useRef<HTMLInputElement>(null);

  function add(thumb: string, run: () => Promise<{ ok: true; imageId: string; url: string } | { ok: false; error: string }>) {
    if (full) return setError(`A listing can have up to ${MAX_PREVIEWS} preview pictures.`);
    setError(undefined);
    const temp = `adding-${Math.random().toString(36).slice(2)}`;
    setItems((now) => [...now, { id: temp, url: thumb, state: "adding" }]);
    queue.current = queue.current.then(async () => {
      const r = await run().catch(() => ({ ok: false as const, error: "Couldn't add that picture. Try again." }));
      if (!r.ok) {
        setItems((now) => now.filter((x) => x.id !== temp));
        return setError(r.error);
      }
      setItems((now) => now.map((x) => (x.id === temp ? { id: r.imageId, url: r.url || thumb, state: "ready" } : x)));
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
    add(thumb, () => addPreviewUpload(listing.id, fd));
    if (input.current) input.current.value = "";
  }

  function move(i: number, by: -1 | 1) {
    const ready = items.filter((x) => x.state === "ready");
    const next = [...ready];
    [next[i], next[i + by]] = [next[i + by], next[i]];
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
  const shown = items;
  const readyCount = items.filter((x) => x.state === "ready").length;

  return (
    <div className="grid gap-3">
      <div>
        <h3 className="text-sm font-semibold">Preview pictures ({live.length}/{MAX_PREVIEWS})</h3>
        <p className="text-xs text-neutral-500">
          Shoppers only see these small, watermarked copies. The full-size pictures go to the buyer. The first picture is the cover.
        </p>
      </div>

      {shown.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((p, i) => (
            <li
              key={p.id}
              className={cn(
                "relative overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 transition-opacity duration-300",
                p.state === "removing" && "pointer-events-none opacity-30",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Preview ${i + 1}`} className={cn("aspect-[3/4] w-full object-cover object-top", p.state === "adding" && "opacity-40 blur-[1px]")} />
              {p.state === "adding" && (
                <span role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-medium text-white">
                  <Spinner className="h-6 w-6" />
                  Adding...
                </span>
              )}
              {i === 0 && p.state === "ready" && <span className="absolute left-2 top-2 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold text-white">Cover</span>}
              {!locked && p.state === "ready" && (
                <>
                  <button type="button" aria-label={`Remove preview ${i + 1}`} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-950/80 text-lg text-white ring-1 ring-white/10 hover:bg-red-600" onClick={() => remove(p.id)}>
                    ×
                  </button>
                  <div className="flex justify-between gap-2 p-2">
                    <Button type="button" size="sm" variant="secondary" className="h-9 flex-1" disabled={i === 0} aria-label={`Move preview ${i + 1} earlier`} onClick={() => move(i, -1)}>←</Button>
                    <Button type="button" size="sm" variant="secondary" className="h-9 flex-1" disabled={i >= readyCount - 1} aria-label={`Move preview ${i + 1} later`} onClick={() => move(i, 1)}>→</Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {!locked && !full && (
        <>
          {ownImages.length > 0 && (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-neutral-300">Add from her images (tap one)</span>
              <div className="flex flex-wrap gap-2">
                {ownImages.map((img) => (
                  <button
                    key={img.which}
                    type="button"
                    aria-label={`Add ${img.label} as a preview`}
                    title={img.label}
                    className="relative h-20 w-16 overflow-hidden rounded-lg border border-neutral-700 hover:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 disabled:opacity-50"
                    onClick={() => add(img.url, () => addPreviewFromCharacter(listing.id, img.which))}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className="h-full w-full object-cover object-top" />
                    <span className="absolute inset-x-0 bottom-0 bg-neutral-950/80 px-1 py-0.5 text-[9px] leading-tight text-neutral-200">{img.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div
            ref={box}
            className="dropzone flex flex-col items-center gap-2 p-4 text-center"
            tabIndex={0}
            onPaste={(e) => upload(clipboardImages(e.clipboardData))}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              upload(e.dataTransfer.files);
            }}
          >
            <UploadIcon className="h-5 w-5 text-neutral-400" />
            <p className="text-xs text-neutral-400">Drop a picture here, paste one with Ctrl+V, or choose a file. JPEG, PNG or WebP, up to 15 MB.</p>
            <Button type="button" variant="secondary" className="h-11 max-sm:w-full" onClick={() => input.current?.click()}>
              Upload a picture
            </Button>
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files)} />
          </div>
        </>
      )}
      {full && !locked && <p className="text-xs text-neutral-400">That's the most previews ({MAX_PREVIEWS}). Remove one to add another.</p>}
    </div>
  );
}

/** How long a video file runs, read by the browser. Rejects a file the browser can't play (so shoppers couldn't either). */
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
  const [working, setWorking] = useState<"" | "uploading" | "removing">("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setUrl(listing.video), [listing.video]);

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
        <div className="relative w-36 overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900">
          <video src={url} muted loop autoPlay playsInline className={cn("aspect-[3/4] w-full object-cover", working === "removing" && "opacity-30")} aria-label="Her preview video" />
          {!locked && working !== "removing" && (
            <button type="button" aria-label="Remove the preview video" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-950/80 text-lg text-white ring-1 ring-white/10 hover:bg-red-600" onClick={() => void remove()} disabled={!!working}>
              ×
            </button>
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
  state: "ready" | "adding" | "removing";
}
