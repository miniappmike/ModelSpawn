"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dropEmail, dropSubject, priceDropEmail, type Signature } from "@/lib/crm/email-html";
import { firstNameFromEmail } from "@/lib/crm/merge";
import {
  AUDIENCE_OPTIONS,
  DEFAULT_AUDIENCE,
  parseAudience,
  parseViewed,
  pickAudience,
  pickPriceAudience,
  VIEWED_OPTIONS,
  type Audience,
  type CrmPerson,
  type ListingViewer,
  type ViewedFilter,
} from "@/lib/crm/people";
import { DEFAULT_FRAME, parseFrame, priceLabel, type Frame } from "@/lib/crm/flyer";
import { dropPercent, priceDropLine, priceDropSubject, viewedWhen } from "@/lib/crm/price-drop";
import type { BlastKind, BlastListing, BlastRow } from "@/lib/crm/data";
import { discardBlast, removeAudience, saveAudience, saveBlastDraft, sendBlastBatch, sendBlastTest, setRemindDrops, setRemindPriceDrops, startBlast, uploadBlastPhoto } from "@/app/(app)/admin/crm-actions";
import { cn } from "@/lib/utils";
import { DropFlyer } from "./drop-flyer";
import { EmailPreview } from "./email-preview";
import { Avatar, Chip, Switch, ago } from "./ui";

type Photo = { path: string; bucket: "marketplace-previews" | "crm-files"; url: string };
export interface SavedAudience {
  name: string;
  audience: Audience;
}

const FILTER_LABEL: Record<keyof Audience, string> = { plan: "Plan", joined: "Joined", activity: "Activity", characters: "Characters" };

/** Admin → CRM → New Drop (kind "drop") and Price Drop (kind "price", emailed to the people who viewed her). */
export function Blasts({
  kind = "drop",
  viewers = {},
  listings,
  blasts,
  people,
  signature,
  remindDrops,
  audiences,
  initialListing,
  blastFrom,
  emailReady,
}: {
  kind?: BlastKind;
  /** Price Drop: who viewed each listing. */
  viewers?: Record<string, ListingViewer[]>;
  listings: BlastListing[];
  blasts: BlastRow[];
  people: CrmPerson[];
  signature: Signature;
  remindDrops: boolean;
  audiences: SavedAudience[];
  initialListing: string | null;
  blastFrom: string;
  emailReady: boolean;
}) {
  const router = useRouter();
  const price = kind === "price";
  const mine = blasts.filter((b) => b.kind === kind);
  const sending = blasts.find((b) => b.status === "sending") ?? null;
  const done = (l: BlastListing) => (price ? l.priceEmailed : l.blasted);
  const startId = initialListing && listings.some((l) => l.id === initialListing) ? initialListing : (listings.find((l) => !done(l))?.id ?? listings[0]?.id ?? null);
  const [listingId, setListingId] = useState<string | null>(startId);
  const listing = listings.find((l) => l.id === listingId) ?? null;
  const draftFor = useCallback((id: string | null) => mine.find((b) => b.status === "draft" && b.listing_id === id) ?? null, [mine]);

  const initialPhoto = (l: BlastListing | null): Photo | null => {
    if (!l) return null;
    const d = draftFor(l.id);
    const fromDraft = d?.image_bucket === "marketplace-previews" ? l.photos.find((p) => p.path === d.image_path) : null;
    const p = fromDraft ?? l.photos[0];
    return p ? { path: p.path, bucket: "marketplace-previews", url: p.url } : null;
  };

  const [photo, setPhoto] = useState<Photo | null>(() => initialPhoto(listing));
  const [frame, setFrame] = useState<Frame>(() => parseFrame(draftFor(startId)?.frame ?? DEFAULT_FRAME));
  const [audience, setAudience] = useState<Audience>(() => parseAudience(draftFor(startId)?.audience ?? DEFAULT_AUDIENCE));
  const [viewed, setViewed] = useState<ViewedFilter>(() => parseViewed((draftFor(startId)?.audience as { viewed?: unknown } | null)?.viewed));
  const [allViewers, setAllViewers] = useState(false);
  const [draft, setDraft] = useState<{ id: string; version: string } | null>(() => {
    const d = draftFor(startId);
    return d ? { id: d.id, version: String(Date.parse(d.updated_at)) } : null;
  });
  const [uploads, setUploads] = useState<Photo[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; failed: number; left: number; total: number; paused?: string } | null>(
    sending ? { sent: sending.sent_count, failed: sending.failed_count, left: Math.max(0, sending.total - sending.sent_count - sending.failed_count), total: sending.total } : null,
  );
  const [remind, setRemind] = useState(remindDrops);
  const [audName, setAudName] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const herViewers = useMemo(() => (listingId ? (viewers[listingId] ?? []) : []), [viewers, listingId]);
  const matched = useMemo(() => (price ? pickPriceAudience(people, { ...audience, viewed }, herViewers) : pickAudience(people, audience)), [price, people, audience, viewed, herViewers]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // The viewers who would get it, most interested first.
  const matchedIds = useMemo(() => new Set(matched.map((p) => p.id)), [matched]);
  const shownViewers = herViewers.filter((v) => matchedIds.has(v.userId) && byId.get(v.userId)?.email);
  const subjectFor = (name: string, cents: number) => (price ? priceDropSubject(name, cents) : dropSubject(name));

  function pickListing(id: string) {
    const l = listings.find((x) => x.id === id) ?? null;
    setListingId(id);
    setPhoto(initialPhoto(l));
    const d = draftFor(id);
    setFrame(parseFrame(d?.frame ?? DEFAULT_FRAME));
    setDraft(d ? { id: d.id, version: String(Date.parse(d.updated_at)) } : null);
    setViewed(parseViewed((d?.audience as { viewed?: unknown } | null)?.viewed));
    setAllViewers(false);
    setConfirm(false);
    setMsg(null);
  }

  // Keeps the draft saved as things change, so the emailed flyer always matches what's on screen.
  const save = useCallback(async () => {
    if (!listingId) return null;
    const run = saveBlastDraft({ id: draft?.id, kind, listingId, imagePath: photo?.path ?? null, imageBucket: photo?.bucket ?? "marketplace-previews", frame, audience: price ? { ...audience, viewed } : audience }).then((r) => {
      if (!r.ok) {
        setMsg({ ok: false, text: r.error });
        return null;
      }
      const d = { id: r.id, version: r.version };
      setDraft(d);
      return d;
    });
    return run;
  }, [listingId, draft?.id, photo, frame, audience, viewed, kind, price]);

  useEffect(() => {
    if (!listingId || sending) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(save, 700);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId, photo?.path, frame, audience, viewed]);

  async function flush() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    return save();
  }

  async function upload(f: File | undefined) {
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    setBusy("upload");
    const r = await uploadBlastPhoto(form);
    setBusy("");
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    const p: Photo = { path: r.path, bucket: "crm-files", url: r.url };
    setUploads((u) => [...u, p]);
    setPhoto(p);
    setFrame(DEFAULT_FRAME);
  }

  async function test() {
    setBusy("test");
    setMsg(null);
    const d = await flush();
    if (!d) return setBusy("");
    const r = await sendBlastTest(d.id);
    setBusy("");
    setMsg(r.ok ? { ok: true, text: `Test sent to ${r.to}.` } : { ok: false, text: r.error });
  }

  async function run(id: string) {
    for (;;) {
      const r = await sendBlastBatch(id);
      if (!r.ok) {
        setMsg({ ok: false, text: r.error });
        break;
      }
      setProgress({ sent: r.sent, failed: r.failed, left: r.left, total: r.total, paused: r.paused });
      if (r.paused || r.left === 0) break;
    }
    setBusy("");
    router.refresh();
  }

  async function send() {
    setBusy("send");
    setMsg(null);
    setConfirm(false);
    const d = await flush();
    if (!d) return setBusy("");
    const r = await startBlast(d.id);
    if (!r.ok) {
      setBusy("");
      return setMsg({ ok: false, text: r.error });
    }
    setProgress({ sent: 0, failed: 0, left: r.total, total: r.total });
    await run(d.id);
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // The personal line, as the first person who'd get it reads it.
  const sample = shownViewers[0] ?? null;
  const sampleEmail = sample ? (byId.get(sample.userId)?.email ?? null) : (matched[0]?.email ?? null);
  const line =
    price && listing?.wasCents
      ? priceDropLine({ name: listing.name, fromCents: listing.wasCents, toCents: listing.priceCents, firstName: firstNameFromEmail(sampleEmail), viewedDay: sample?.lastDay ?? null })
      : "";
  const previewHtml = !(listing && draft)
    ? ""
    : (() => {
        const common = {
          name: listing.name,
          flyerUrl: `${origin}/api/email/flyer/${draft.id}?v=${draft.version}`,
          listingUrl: `${origin}/marketplace/${listing.id}`,
          appUrl: origin,
          signature: signature.onBlasts ? signature : null,
          unsubscribeUrl: `${origin}/unsubscribe`,
        };
        return price ? priceDropEmail({ ...common, toCents: listing.priceCents, line }).html : dropEmail(common).html;
      })();
  const photos: Photo[] = [...(listing?.photos.map((p) => ({ path: p.path, bucket: "marketplace-previews" as const, url: p.url })) ?? []), ...uploads];
  const newDrops = price ? [] : listings.filter((l) => !l.blasted && l.publishedAt && Date.now() - Date.parse(l.publishedAt) < 14 * 86_400_000);

  const flyer = listing ? (
    <div className="flex flex-col gap-3">
      <DropFlyer name={listing.name} priceCents={listing.priceCents} wasCents={price ? listing.wasCents : null} photoUrl={photo?.url ?? null} frame={frame} onFrame={setFrame} className="shadow-2xl" />
      <label className="flex items-center gap-3 text-sm text-neutral-400">
        Zoom
        <input type="range" min={1} max={3} step={0.01} value={frame.zoom} onChange={(e) => setFrame({ ...frame, zoom: Number(e.target.value) })} className="flex-1 accent-brand-500" />
        <button type="button" className="text-xs font-semibold hover:text-neutral-100" onClick={() => setFrame(DEFAULT_FRAME)}>
          Reset
        </button>
      </label>
    </div>
  ) : null;

  if (sending || (progress && busy === "send")) {
    const p = progress ?? { sent: 0, failed: 0, left: 0, total: 0 };
    const pct = p.total ? Math.round(((p.sent + p.failed) / p.total) * 100) : 0;
    const name = sending?.name ?? listing?.name ?? "her";
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 rounded-xl border border-neutral-800 bg-neutral-900/60 p-6">
        <h3 className="font-display text-lg font-bold text-neutral-50">Sending &quot;{sending?.kind === "price" || (!sending && price) ? priceDropSubject(name, listing?.priceCents ?? 0) : dropSubject(name)}&quot;</h3>
        <div className="h-2 overflow-hidden rounded-full bg-neutral-800">
          <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-sm text-neutral-400">
          {p.sent} of {p.total} sent{p.failed ? ` · ${p.failed} skipped or failed` : ""}. Keep this tab open until it finishes.
        </p>
        {p.paused && <p className="text-sm text-amber-300">{p.paused}</p>}
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`}>{msg.text}</p>}
        {sending && busy !== "send" && (
          <Button
            onClick={() => {
              setBusy("send");
              setMsg(null);
              run(sending.id);
            }}
          >
            Continue sending
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-400">{price ? "Email the people who looked at a model when her price goes down." : "Email everyone (or a slice) a flyer of a model you just listed."}</p>
        <label className="flex items-center gap-3 text-sm text-neutral-300">
          {price ? "Remind me when a price drops" : "Remind me to blast every new drop"}
          <Switch
            label={price ? "Remind me when a price drops" : "Remind me to blast every new drop"}
            on={remind}
            onChange={async (on) => {
              setRemind(on);
              const r = await (price ? setRemindPriceDrops(on) : setRemindDrops(on));
              if (!r.ok) setRemind(!on);
            }}
          />
        </label>
      </div>
      {!emailReady && (
        <p className="rounded-lg border border-amber-400/40 bg-amber-400/5 px-4 py-3 text-sm text-amber-200">
          Email isn&apos;t connected yet, so Send is off. Add RESEND_API_KEY and EMAIL_BLAST_FROM (or GMAIL_APP_PASSWORD) in Vercel.
        </p>
      )}
      {listings.length === 0 ? (
        <p className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-8 text-center text-sm text-neutral-500">
          {price ? "No model's price has dropped. Lower a price on the Marketplace, then come back to email the people who viewed her." : "No models are on the Marketplace right now. List one, then come back to blast it."}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-6">
            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">1 · The model</h3>
              <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
                {listings.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => pickListing(l.id)}
                    className={cn("relative w-32 shrink-0 overflow-hidden rounded-xl border text-left transition-colors", l.id === listingId ? "border-brand-500 ring-2 ring-brand-500/40" : "border-neutral-800 hover:border-neutral-600")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {l.photos[0] ? <img src={l.photos[0].url} alt="" className="aspect-[3/4] w-full object-cover" /> : <div className="aspect-[3/4] bg-neutral-800" />}
                    <div className="p-2">
                      <div className="truncate text-sm font-semibold text-neutral-100">{l.name}</div>
                      {price && l.wasCents ? (
                        <div className="text-xs text-neutral-500">
                          <s>{priceLabel(l.wasCents)}</s> <b className="text-brand-200">{priceLabel(l.priceCents)}</b>
                          <br />
                          dropped {ago(l.droppedAt)}
                        </div>
                      ) : (
                        <div className="text-xs text-neutral-500">
                          {priceLabel(l.priceCents)} · {ago(l.publishedAt)}
                        </div>
                      )}
                    </div>
                    {price ? (
                      l.priceEmailed ? (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-neutral-300">Emailed</span>
                      ) : l.wasCents ? (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold text-white">-{dropPercent(l.wasCents, l.priceCents)}%</span>
                      ) : null
                    ) : l.blasted ? (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-neutral-300">Blasted</span>
                    ) : remind && newDrops.some((n) => n.id === l.id) ? (
                      <span className="absolute left-1.5 top-1.5 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-bold text-white">New</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">2 · Her photo</h3>
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <button
                    key={p.path}
                    type="button"
                    onClick={() => {
                      setPhoto(p);
                      setFrame(DEFAULT_FRAME);
                    }}
                    className={cn("size-20 overflow-hidden rounded-lg border-2", photo?.path === p.path ? "border-brand-500" : "border-transparent opacity-80 hover:opacity-100")}
                    aria-label="Use this photo"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt="" className="size-full object-cover" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-neutral-700 text-xs font-semibold text-neutral-400 hover:border-neutral-500 hover:text-neutral-200"
                >
                  <span className="text-lg leading-none">+</span>
                  {busy === "upload" ? "Uploading" : "Upload"}
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
              <p className="mt-2 text-xs text-neutral-500">Drag the photo on the flyer to frame her, and zoom with the slider.</p>
              {/* On phones the flyer sits right under the photos; on computers it stays beside everything. */}
              {listing && <div className="mt-4 lg:hidden">{flyer}</div>}
            </section>

            <section>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">3 · Who gets it</h3>
              {audiences.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-neutral-500">Saved:</span>
                  {audiences.map((a) => (
                    <span key={a.name} className="inline-flex items-center">
                      <Chip active={JSON.stringify(parseAudience(a.audience)) === JSON.stringify(audience)} onClick={() => setAudience(parseAudience(a.audience))}>
                        {a.name}
                      </Chip>
                      <button
                        type="button"
                        aria-label={`Remove ${a.name}`}
                        className="-ml-1 px-1.5 text-xs text-neutral-500 hover:text-red-300"
                        onClick={async () => {
                          await removeAudience(a.name);
                          router.refresh();
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
                {price && listing && (
                  <>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                      <span className="w-24 shrink-0 pt-1.5 text-[13px] font-semibold text-neutral-400">Viewed her</span>
                      <div className="flex flex-wrap gap-1.5">
                        {VIEWED_OPTIONS.map(([v, label]) => {
                          const n = v === "anyone" ? null : pickPriceAudience(people, { ...audience, viewed: v }, herViewers).length;
                          return (
                            <Chip key={v} active={viewed === v} onClick={() => setViewed(v)}>
                              {v === "viewed" ? `Viewed ${listing.name}` : label}
                              {n !== null ? ` · ${n}` : ""}
                            </Chip>
                          );
                        })}
                      </div>
                    </div>
                    {shownViewers.length > 0 ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                        <span className="hidden w-24 shrink-0 sm:block" />
                        <ul className="min-w-0 flex-1 overflow-hidden rounded-lg border border-neutral-800 bg-neutral-950/40">
                          {(allViewers ? shownViewers : shownViewers.slice(0, 4)).map((v) => {
                            const p = byId.get(v.userId)!;
                            return (
                              <li key={v.userId} className="flex items-center gap-2.5 border-b border-neutral-800 px-3 py-2 last:border-b-0">
                                <Avatar email={p.email!} size="sm" />
                                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-neutral-100">{p.email}</span>
                                {v.liked && <span className="shrink-0 text-[11px] font-semibold text-brand-200">♥ Liked</span>}
                                <span className="hidden shrink-0 text-xs text-neutral-500 sm:inline">
                                  {v.views > 0 ? `${v.views} ${v.views === 1 ? "view" : "views"} · ${v.views === 1 ? "" : "last "}${viewedWhen(v.lastDay!).replace(/^on /, "")}` : "hearted her"}
                                </span>
                              </li>
                            );
                          })}
                          {shownViewers.length > 4 && (
                            <li className="px-3 py-2 text-xs text-neutral-400">
                              {allViewers ? "" : `and ${shownViewers.length - 4} more who viewed her · `}
                              <button type="button" className="font-semibold text-brand-200 hover:text-brand-100" onClick={() => setAllViewers(!allViewers)}>
                                {allViewers ? "Show fewer" : "Show all"}
                              </button>
                            </li>
                          )}
                        </ul>
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-500 sm:pl-[6.5rem]">Nobody signed in has viewed her yet. Visitors who weren&apos;t signed in can&apos;t be emailed.</p>
                    )}
                  </>
                )}
                {(Object.keys(AUDIENCE_OPTIONS) as (keyof Audience)[]).map((k) => (
                  <div key={k} className="flex flex-col gap-2 sm:flex-row sm:items-start">
                    <span className="w-24 shrink-0 pt-1.5 text-[13px] font-semibold text-neutral-400">{FILTER_LABEL[k]}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {AUDIENCE_OPTIONS[k].map(([v, label]) => (
                        <Chip key={v} active={audience[k] === v} onClick={() => setAudience({ ...audience, [k]: v } as Audience)}>
                          {label}
                        </Chip>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 pt-3">
                  <p className="text-sm text-neutral-300">
                    <b className="text-lg text-neutral-50">{matched.length}</b>{" "}
                    {price && viewed !== "anyone" && listing
                      ? `${matched.length === 1 ? "person" : "people"} ${viewed === "viewed" ? "viewed" : "viewed or liked"} ${listing.name} and ${matched.length === 1 ? "matches" : "match"}`
                      : matched.length === 1
                        ? "person matches"
                        : "people match"}
                    <span className="block text-xs text-neutral-500">{price ? "People who unsubscribed or turned off drop emails are always left out." : "People who unsubscribed are always left out."}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Input value={audName} onChange={(e) => setAudName(e.target.value)} placeholder="Audience name" className="h-8 w-40" maxLength={40} />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!audName.trim()}
                      onClick={async () => {
                        const r = await saveAudience({ name: audName, audience });
                        if (!r.ok) return setMsg({ ok: false, text: r.error });
                        setAudName("");
                        router.refresh();
                      }}
                    >
                      Save as audience
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {listing && (
              <section className="flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
                <div className="text-sm">
                  <span className="text-neutral-500">Subject </span>
                  <span className="font-semibold text-neutral-100">{subjectFor(listing.name, listing.priceCents)}</span>
                </div>
                <div className="text-xs text-neutral-500">From {blastFrom} · replies go to the ModelSpawn Gmail</div>
                {price && line && (
                  <div className="rounded-lg bg-neutral-950/50 px-3 py-2.5 text-sm leading-relaxed text-neutral-300">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Under the flyer, for each person</div>
                    {line}
                  </div>
                )}
                {msg && <p className={`text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`}>{msg.text}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!!busy}
                    onClick={async () => {
                      await flush();
                      setPreview(true);
                    }}
                  >
                    Preview email
                  </Button>
                  <Button variant="secondary" size="sm" onClick={test} disabled={!!busy || !emailReady}>
                    {busy === "test" ? "Sending…" : "Send a test to me"}
                  </Button>
                  {confirm ? (
                    <>
                      <Button size="sm" onClick={send} disabled={!!busy}>
                        Yes, send to {matched.length}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onClick={() => setConfirm(true)} disabled={!!busy || !emailReady || !matched.length || !photo}>
                      Send to {matched.length} {matched.length === 1 ? "person" : "people"}
                    </Button>
                  )}
                  {draft && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-neutral-500"
                      onClick={async () => {
                        await discardBlast(draft.id);
                        setDraft(null);
                        router.refresh();
                      }}
                    >
                      Discard draft
                    </Button>
                  )}
                </div>
              </section>
            )}
          </div>

          {listing && (
            <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">{flyer}</aside>
          )}
        </div>
      )}

      {mine.filter((b) => b.status === "sent").length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">{price ? "Past price drops" : "Past blasts"}</h3>
          <ul className="flex flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
            {mine
              .filter((b) => b.status === "sent")
              .map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-neutral-800 px-4 py-3 text-sm last:border-b-0">
                  <span className="min-w-0 flex-1 truncate font-semibold text-neutral-100">{b.name ?? "Model"}</span>
                  <span className="text-neutral-400">{b.sent_count} sent</span>
                  <span className="text-xs text-neutral-500">{ago(b.sent_at)}</span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {listing && draft && (
        <EmailPreview
          open={preview}
          onClose={() => setPreview(false)}
          html={previewHtml}
          subject={subjectFor(listing.name, listing.priceCents)}
          from={blastFrom}
          to={price ? "each person, with their own line" : "everyone in the audience"}
          controls={
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-neutral-400">Photo:</span>
              {photos.map((p) => (
                <button
                  key={p.path}
                  type="button"
                  onClick={async () => {
                    setPhoto(p);
                    setFrame(DEFAULT_FRAME);
                  }}
                  className={cn("size-12 overflow-hidden rounded-md border-2", photo?.path === p.path ? "border-brand-500" : "border-transparent opacity-75 hover:opacity-100")}
                  aria-label="Use this photo"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          }
          footer={
            <>
              {msg && <p className={`mr-auto text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`}>{msg.text}</p>}
              <Button size="sm" variant="ghost" onClick={() => setPreview(false)}>
                Close
              </Button>
              <Button size="sm" variant="secondary" onClick={test} disabled={!!busy || !emailReady}>
                {busy === "test" ? "Sending…" : "Send a test to me"}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
