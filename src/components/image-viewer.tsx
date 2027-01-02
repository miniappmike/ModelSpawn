"use client";

import { DownloadLink } from "@/components/download-link";
import { freshViewUrl } from "@/lib/fresh-url";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/info-tip";
import { EyeIcon } from "@/components/icons";
import { Pencil, PinOff, RefreshCw } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { tokenGate } from "@/components/out-of-tokens";
import { useToast } from "@/components/toast";
import { PinToReferences } from "@/components/pin-to-references";
import { regenerateImage } from "@/app/(app)/generate/actions";
import { imageInfo, type ImageInfo } from "@/lib/pin-client";
import { checkGeneration, POLL_MS } from "@/lib/generation-check";
import { regenLabel, regenRoot } from "@/lib/regen-label";
import { rememberGeneration, forgetGeneration, waitOrWake } from "@/lib/pending-generations";
import { deleteGeneration } from "@/app/(app)/history/actions";
import { unpinFromReferences } from "@/app/(app)/characters/pin-actions";
import { generationDeleted, reportGeneration, SEND_TO_EDIT_EVENT, SEND_TO_EDIT_KEY, SEND_TO_VARIANTS_EVENT, SEND_TO_VARIANTS_KEY, VIEW_IMAGE_EVENT, type ViewableImage } from "@/lib/panel-events";

// For each generated image: the character it can be pinned to and whether it can be regenerated (and for how many
// tokens), remembered so stepping between images shows Pin It and Regenerate at once.
const infoCache = new Map<string, ImageInfo>();
// How long Regenerate keeps checking a job from the viewer (about 10 minutes); the tray keeps checking after that.
const REGEN_MAX_POLLS = 75;
const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
const clamp = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
// Room kept around the picture when fitting it: the buttons at the top lie over the stage, and the same again below
// keeps it centred. Phones get a thinner side margin.
const fitMargin = (w: number) => ({ x: w < 640 ? 16 : 48, y: 112 });
// How much of the picture always stays on screen, so it can't be dragged or flicked out of reach.
const KEEP_VISIBLE = 80;
// Touch: how far a finger may wander and still count as a tap, how close two taps must be to be a double tap, and how
// far a sideways swipe must go to step to the next picture.
const TAP_SLOP = 10;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP = 32;
const SWIPE_DISTANCE = 64;
const DOUBLE_TAP_ZOOM = 2.5;

type View = { s: number; x: number; y: number };

// Full-screen image viewer, opened with viewImage(). Mouse: drag to move, scroll to zoom, double-click to switch
// between fitting the screen and actual size. Touch: pinch to zoom, drag to move, double tap to recentre (or zoom in
// when it is already centred), swipe sideways to step through the gallery, tap outside the picture to close.
export function ImageViewer() {
  const [image, setImage] = useState<ViewableImage | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  // Scale and position together, also readable synchronously so a gesture can build on the last frame.
  const [view, setViewState] = useState<View>({ s: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  // Glides to the new view (fit, double tap, snapping back) instead of jumping; off while a finger is down.
  const [smooth, setSmooth] = useState(false);
  // Blurred pictures stay blurred here until Show is pressed (per picture, only while the viewer is open).
  const [shown, setShown] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!image) setShown(new Set());
  }, [image]);
  // True while the picture sits fitted and centred: a sideways swipe then steps through the gallery.
  const atFit = useRef(true);
  const scale = view.s;
  const [fullscreen, setFullscreen] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const naturalRef = useRef(natural);
  naturalRef.current = natural;
  const { toast, show } = useToast(2000);
  // The character this image was made for, so Pin It can be offered wherever the image is opened from.
  const router = useRouter();
  const pathname = usePathname();

  // Copies the picture itself. Clipboards take PNG, so a JPEG is redrawn as one (from the file, so nothing is tainted).
  async function copyImage(urls: (string | null | undefined)[]) {
    try {
      // Tries each address in turn (the download link, then the plain one); one may be refused by the browser.
      const given = urls.filter((u): u is string => !!u);
      const png = (async () => {
        // Storage links are signed again first: ones signed when the page loaded run out after an hour.
        const tryUrls = await Promise.all(given.map(async (u) => (await freshViewUrl(u)) ?? u));
        // Directly first; if the picture's host won't let this page read it (a TypeError), through the site itself
        // (/api/image-copy, for the person's own pictures only).
        const attempts = [
          ...tryUrls.map((u) => () => fetch(u, { mode: "cors", credentials: "omit" })),
          ...tryUrls.filter((u) => /^https?:/.test(u)).map((u) => () => fetch(`/api/image-copy?u=${encodeURIComponent(u)}`)),
        ];
        let last: unknown = new Error("load");
        for (const attempt of attempts) {
          try {
            const r = await attempt();
            if (r.ok) return await r.blob();
            last = new Error(String(r.status));
          } catch (err) {
            last = err;
          }
        }
        throw last;
      })()
        .then(async (blob) => {
          if (blob.type === "image/png") return blob;
          const bmp = await createImageBitmap(blob);
          const canvas = document.createElement("canvas");
          canvas.width = bmp.width;
          canvas.height = bmp.height;
          canvas.getContext("2d")!.drawImage(bmp, 0, 0);
          return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
        });
      // The promise goes straight into the ClipboardItem, so the copy still counts as part of the click.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      show("Image copied");
    } catch (err) {
      console.error("Copy image failed", err);
      const why = err instanceof Error && err.name && err.name !== "Error" ? ` (${err.name})` : err instanceof TypeError ? " (the picture's address refused the copy)" : "";
      show(`Couldn't copy the image${why}. Use Download instead.`);
    }
  }

  // Deletes this generated image from storage (after asking), then shows the next one in the gallery, or closes.
  const [deleting, setDeleting] = useState(false);
  // The prompt panel above the bar; stays open while stepping through a gallery, showing each image's prompt.
  const [promptOpen, setPromptOpen] = useState(false);
  const promptOpenRef = useRef(false);
  promptOpenRef.current = promptOpen;
  async function deleteCurrent(img: ViewableImage) {
    if (!img.generationId || !window.confirm("Delete this image? It is removed from storage everywhere and can't be brought back.")) return;
    setDeleting(true);
    const r = await deleteGeneration(img.generationId);
    setDeleting(false);
    if (!r.ok) return show(r.error);
    generationDeleted(img.generationId);
    infoCache.delete(img.generationId);
    const list = img.gallery ?? [];
    const at = list.findIndex((x) => x.url === img.url);
    const rest = list.filter((x) => x.url !== img.url);
    router.refresh();
    if (!rest.length) return close();
    setNatural(null);
    setImage({ ...rest[Math.min(Math.max(at, 0), rest.length - 1)], gallery: rest });
  }

  // Unpin: takes one of her reference photos off her references (the file itself stays until she is deleted), then
  // shows the next photo in the gallery, or closes when it was the last one. The page behind refreshes its list.
  const [unpinning, setUnpinning] = useState(false);
  async function unpinCurrent(img: ViewableImage) {
    const ref = img.reference;
    if (!ref || unpinning || !window.confirm("Unpin this photo? It comes off her reference photos.")) return;
    setUnpinning(true);
    const r = await unpinFromReferences(ref).catch((): Awaited<ReturnType<typeof unpinFromReferences>> => ({ ok: false, error: "Couldn't unpin it. Try again." }));
    setUnpinning(false);
    if (!r.ok) return show(r.error);
    const list = img.gallery ?? [];
    const at = list.findIndex((x) => x.url === img.url);
    const rest = list.filter((x) => x.url !== img.url);
    router.refresh();
    show("Unpinned from her reference photos");
    if (!rest.length) return close();
    setNatural(null);
    setImage({ ...rest[Math.min(Math.max(at, 0), rest.length - 1)], gallery: rest });
  }

  // Opens Variants with this picture in its "Generated image" slot.
  function sendToVariants(img: ViewableImage) {
    try {
      sessionStorage.setItem(SEND_TO_VARIANTS_KEY, JSON.stringify({ generationId: img.generationId ?? null, url: img.downloadUrl ?? img.url }));
    } catch {
      return show("Couldn't open Variants in this window.");
    }
    close();
    if (pathname.startsWith("/variants")) window.dispatchEvent(new Event(SEND_TO_VARIANTS_EVENT));
    else router.push("/variants");
  }

  // Opens Director on "Edit a photo" with this picture as @image1.
  function sendToEdit(img: ViewableImage) {
    try {
      sessionStorage.setItem(SEND_TO_EDIT_KEY, JSON.stringify({ generationId: img.generationId ?? null, url: img.downloadUrl ?? img.url }));
    } catch {
      return show("Couldn't open Director in this window.");
    }
    close();
    if (pathname.startsWith("/director")) window.dispatchEvent(new Event(SEND_TO_EDIT_EVENT));
    else router.push("/director");
  }

  useEffect(() => {
    const onView = (e: Event) => {
      const detail = (e as CustomEvent<ViewableImage>).detail;
      if (!detail?.url) return;
      returnFocus.current = document.activeElement as HTMLElement | null;
      setNatural(null);
      setImage(detail);
    };
    window.addEventListener(VIEW_IMAGE_EVENT, onView);
    return () => window.removeEventListener(VIEW_IMAGE_EVENT, onView);
  }, []);

  // Keeps part of the picture on screen whatever the gesture asked for.
  const setView = useCallback((next: View, glide = false) => {
    const n = naturalRef.current;
    const r = stage.current?.getBoundingClientRect();
    let { x, y } = next;
    if (n && r) {
      const limX = Math.max(0, (n.w * next.s + r.width) / 2 - KEEP_VISIBLE);
      const limY = Math.max(0, (n.h * next.s + r.height) / 2 - KEEP_VISIBLE);
      x = Math.min(limX, Math.max(-limX, x));
      y = Math.min(limY, Math.max(-limY, y));
    }
    const v = { s: next.s, x, y };
    viewRef.current = v;
    setSmooth(glide);
    setViewState(v);
  }, []);

  const fitScale = useCallback(() => {
    if (!natural) return 1;
    const r = stage.current?.getBoundingClientRect();
    const w = r?.width || window.innerWidth;
    const h = r?.height || window.innerHeight;
    const m = fitMargin(w);
    return clamp(Math.min((w - m.x) / natural.w, (h - m.y) / natural.h));
  }, [natural]);

  const fit = useCallback(
    (glide = false) => {
      atFit.current = true;
      setView({ s: fitScale(), x: 0, y: 0 }, glide);
    },
    [fitScale, setView],
  );

  useEffect(() => {
    if (natural) fit();
  }, [natural, fit]);

  // Turning the phone or resizing the window refits a picture that was fitted.
  useEffect(() => {
    if (!natural) return;
    const onResize = () => {
      if (atFit.current) fit();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [natural, fit]);

  // Steps to the next (1) or previous (-1) picture of the gallery, wrapping round.
  const step = useCallback(
    (dir: 1 | -1) => {
      const list = image?.gallery;
      if (!image || !list || list.length < 2) return false;
      const at = Math.max(0, list.findIndex((x) => x.url === image.url));
      setNatural(null);
      setImage({ ...list[(at + dir + list.length) % list.length], gallery: list });
      return true;
    },
    [image],
  );

  const generationId = image?.generated ? image.generationId : null;
  // Looked up for this image and, in the background, for the others in its gallery, so the button is already there
  // when you step to the next picture instead of appearing after the other buttons.
  const [, pinTick] = useState(0);
  // Bumped to look up again, a few seconds later, any image whose lookup failed (a few times at most).
  const [retry, setRetry] = useState(0);
  useEffect(() => setRetry(0), [generationId]);
  const galleryIds = (image?.gallery ?? []).map((x) => (x.generated ? x.generationId : null)).filter((x): x is string => !!x).join(",");
  useEffect(() => {
    const ids = [...new Set([generationId, ...galleryIds.split(",")].filter((x): x is string => !!x && !infoCache.has(x)))];
    if (!ids.length) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      // One request for the whole gallery, sent as a plain request rather than a server action: the browser runs server
      // actions one at a time, so on the Variants page a running plan or progress checks held the lookup back and the
      // spot where Pin It goes stayed an empty box. A lookup that fails (or an image not finished yet) is not
      // remembered, so the next look asks again instead of leaving the image without Pin It and Regenerate.
      const found = await imageInfo(ids);
      let missed = false;
      for (const id of ids) {
        if (!found[id]) missed = true;
        else if (!infoCache.has(id)) infoCache.set(id, found[id]);
      }
      if (alive && Object.keys(found).length) pinTick((n) => n + 1);
      if (missed && alive && retry < 4) timer = setTimeout(() => setRetry((n) => n + 1), 3000);
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [generationId, galleryIds, retry]);
  const pinKnown = !!generationId && infoCache.has(generationId);
  const info = generationId ? infoCache.get(generationId) ?? null : null;
  const pinCharacter = info?.pin ?? null;

  // Regenerate: runs this image's generation again (same prompt, character, pictures and settings) as a new image
  // beside it. The images whose regenerate is still starting, by the original's generation id, so their button shows
  // "Regenerating…" until the new job has started; then it frees up (with a toast) while the new image keeps generating.
  const [regenerating, setRegenerating] = useState<Set<string>>(new Set());
  const setRegen = (id: string, on: boolean) =>
    setRegenerating((cur) => {
      const next = new Set(cur);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  async function regenerate(img: ViewableImage) {
    const original = img.generationId;
    if (!original || regenerating.has(original)) return;
    setRegen(original, true);
    const { label, root } = regenLabel(original, img.title);
    const tray = { key: crypto.randomUUID(), label, prompt: img.prompt ?? "" };
    const started = await regenerateImage(original, crypto.randomUUID()).catch(
      (): Awaited<ReturnType<typeof regenerateImage>> => ({ ok: false, error: "Couldn't start the image. Try again." }),
    );
    if (!started.ok) {
      setRegen(original, false);
      // Out of tokens opens the Out of Tokens pop-up (over the viewer); the message shows here either way.
      return show(tokenGate(started.error));
    }
    const newId = started.generationId;
    regenRoot.set(newId, root);
    // The new image has started: free the button so it can be pressed again, and say so.
    setRegen(original, false);
    show("New image started. You can regenerate again.");
    // The tray shows it generating (and keeps checking if this gives up), and a reload of the page picks it back up.
    reportGeneration({ ...tray, state: "generating", generationId: newId });
    rememberGeneration({ generationId: newId, key: tray.key, request: `regen:${original}`, path: location.pathname, label: tray.label, prompt: tray.prompt, startedAt: Date.now() });
    for (let polls = 0, errors = 0; polls < REGEN_MAX_POLLS; polls++) {
      await waitOrWake(POLL_MS);
      const status = await checkGeneration(newId).catch(() => null);
      if (!status) continue;
      if (!status.ok) {
        if (++errors < 3) continue;
        forgetGeneration(newId);
        reportGeneration({ ...tray, state: "failed", error: status.error });
        return show(status.error);
      }
      errors = 0;
      if (status.state === "failed") {
        forgetGeneration(newId);
        reportGeneration({ ...tray, state: "failed", error: status.error });
        return show(status.error ?? "The new image failed. Nothing more was charged.");
      }
      if (status.state !== "complete") continue;
      reportGeneration({ ...tray, state: "ready", url: status.url, downloadUrl: status.downloadUrl });
      // The new image is the same job run again (same character, same request), so it gets the original's Pin It and
      // Regenerate straight away, without a lookup that can queue behind the page refresh below.
      const known = infoCache.get(original);
      if (known && !infoCache.has(newId)) infoCache.set(newId, known);
      const made: ViewableImage = { url: status.url, downloadUrl: status.downloadUrl, prompt: img.prompt, title: label, generated: true, generationId: newId };
      // Added to the gallery just after the original (which stays); shown at once if the original is still on screen.
      setImage((cur) => {
        if (!cur) return cur;
        const list = cur.gallery?.length ? cur.gallery : [cur];
        const at = list.findIndex((x) => x.generationId === original);
        const gallery = at === -1 ? [...list, made] : [...list.slice(0, at + 1), made, ...list.slice(at + 1)];
        if (cur.generationId === original) {
          setNatural(null);
          return { ...made, gallery };
        }
        return { ...cur, gallery };
      });
      show("New image added");
      router.refresh();
      return;
    }
    // Still running: the tray keeps checking and shows it when it's ready.
    reportGeneration({ ...tray, state: "generating", generationId: newId, detached: true });
    show("Still working on it. It will show up in the tray and in History when it's ready.");
  }

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setImage(null);
    setPromptOpen(false);
    returnFocus.current?.focus?.();
  }, []);

  useEffect(() => {
    if (!image) return;
    closeButton.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    // Safari's own two-finger page zoom would fight the viewer's pinch.
    const noPageZoom = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", noPageZoom);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("gesturestart", noPageZoom);
    };
  }, [image]);

  // Esc closes the viewer wherever focus is (clicking or dragging the picture moves focus off the viewer), before
  // anything underneath, such as the History panel, sees it.
  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.target instanceof Element && e.target.closest("input, textarea, select")) return;
        if (!step(e.key === "ArrowRight" ? 1 : -1)) return;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.key !== "Escape") return;
      // In full screen the browser uses Esc to leave it; the viewer stays open.
      if (document.fullscreenElement) return;
      e.preventDefault();
      e.stopPropagation();
      // Esc closes the prompt panel first, then the viewer.
      if (promptOpenRef.current) setPromptOpen(false);
      else close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [image, close, step]);

  // Zooms by `factor`, keeping the point under (cx, cy) (relative to the stage centre) still.
  const zoomAt = useCallback(
    (factor: number, cx = 0, cy = 0, glide = false) => {
      const v = viewRef.current;
      const next = clamp(v.s * factor);
      const ratio = next / v.s;
      atFit.current = false;
      setView({ s: next, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio }, glide);
    },
    [setView],
  );

  const fromCentre = (clientX: number, clientY: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  };

  // Native listener so the page under the viewer never scrolls (React's wheel handler is passive).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = fromCentre(e.clientX, e.clientY);
      // A touchpad pinch arrives as a wheel event with ctrlKey and small steps, so it gets a stronger factor. Pinching
      // works the same whatever the touchpad's (reverse) scroll setting; a two-finger scroll follows that setting.
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), c.x, c.y);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [image, zoomAt]);

  // The gesture in progress: where the first finger went down, whether it was on the picture, whether the picture was
  // fitted then, and whether a second finger joined (a pinch is never a tap or a swipe).
  const press = useRef<{ x: number; y: number; onImage: boolean; touch: boolean; wasFit: boolean; pinched: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const lastPointerType = useRef("mouse");

  // Closing on a tap leaves the browser's follow-up click with nothing under the finger but the page, where it would
  // open whatever is there (often the same picture again). That one click is swallowed.
  function closeFromTap() {
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      done();
    };
    const done = () => window.removeEventListener("click", swallow, true);
    window.addEventListener("click", swallow, true);
    window.setTimeout(done, 400);
    close();
  }

  function onPointerDown(e: React.PointerEvent) {
    lastPointerType.current = e.pointerType;
    setSmooth(false);
    if (pointers.current.size === 0) {
      // Read before capture: once captured, every event's target is the stage.
      press.current = {
        x: e.clientX,
        y: e.clientY,
        onImage: (e.target as HTMLElement).tagName === "IMG",
        touch: e.pointerType === "touch",
        wasFit: atFit.current,
        pinched: false,
      };
    } else if (press.current) {
      press.current.pinched = true;
    }
    stage.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function onPointerMove(e: React.PointerEvent) {
    const all = pointers.current;
    const prev = all.get(e.pointerId);
    if (!prev) return;
    const v = viewRef.current;
    if (all.size === 1) {
      const p = press.current;
      // A finger resting on the glass jitters; don't let that nudge a fitted picture off centre.
      if (p && !p.pinched && Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_SLOP) return;
      atFit.current = false;
      setView({ s: v.s, x: v.x + e.clientX - prev.x, y: v.y + e.clientY - prev.y });
    } else if (all.size === 2) {
      // Pinch: zoom by how much the two fingers moved apart, around their midpoint, and follow the midpoint as it
      // moves, so two fingers can zoom and pan in one motion.
      const other = [...all.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 0 && after > 0) {
        const c0 = fromCentre((prev.x + other.x) / 2, (prev.y + other.y) / 2);
        const c1 = fromCentre((e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
        const next = clamp(v.s * (after / before));
        const ratio = next / v.s;
        atFit.current = false;
        setView({ s: next, x: c1.x - (c0.x - v.x) * ratio, y: c1.y - (c0.y - v.y) * ratio });
      }
    }
    all.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    const p = press.current;
    press.current = null;
    if (!p || e.type !== "pointerup") return p?.touch && viewRef.current.s < fitScale() ? fit(true) : undefined;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const tap = !p.pinched && Math.hypot(dx, dy) < TAP_SLOP;

    if (tap && !p.onImage) return p.touch ? closeFromTap() : close();
    if (!p.touch) return;

    if (tap) {
      const now = Date.now();
      const last = lastTap.current;
      if (last && now - last.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_TAP_SLOP) {
        lastTap.current = null;
        // Double tap: back to fitted and centred; from there, zoom in on the spot that was tapped.
        if (!atFit.current) return fit(true);
        const c = fromCentre(e.clientX, e.clientY);
        return zoomAt(DOUBLE_TAP_ZOOM, c.x, c.y, true);
      }
      lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      return;
    }
    lastTap.current = null;

    // A fitted picture swiped sideways steps through the gallery; otherwise it settles back in the centre.
    if (p.wasFit && !p.pinched) {
      if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5 && step(dx < 0 ? 1 : -1)) return;
      return fit(true);
    }
    // Pinched smaller than the screen: spring back to fitted.
    if (viewRef.current.s <= fitScale() * 1.02) fit(true);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "+" || e.key === "=") zoomAt(1.25, 0, 0, true);
    else if (e.key === "-") zoomAt(0.8, 0, 0, true);
    else if (e.key === "0") fit();
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await overlay.current?.requestFullscreen();
    } catch {
      // Some browsers refuse full screen inside frames; the viewer still works without it.
    }
  }

  if (!image) return null;

  const gallery = image.gallery && image.gallery.length > 1 ? image.gallery : null;
  const canFullscreen = typeof document !== "undefined" && document.fullscreenEnabled;
  // Phones: every action is a full-height button sharing the row evenly, so the bar is tidy rows of big targets.
  const action = "max-sm:h-11 max-sm:min-w-[30%] max-sm:flex-1";

  return createPortal(
    <div
      ref={overlay}
      role="dialog"
      aria-modal="true"
      aria-label={image.title ?? "Image"}
      onKeyDown={onKeyDown}
      // The empty parts of the bars around the picture close it too.
      onClick={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.viewerBar !== undefined) close();
      }}
      // Solid backdrop: blurring the page behind a picture that is being zoomed left stale strips of it on phones.
      // Above pop-ups (z-60, 65) it can be opened from, such as the Vibes shoot; below Out of Tokens (z-70).
      className="fixed inset-0 z-[66] flex animate-fade-in flex-col overscroll-contain bg-black text-neutral-100 sm:bg-black/95"
    >
      <div data-viewer-bar className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex flex-wrap justify-end gap-2">
        <Button type="button" size="sm" variant="secondary" className="max-sm:hidden" onClick={() => fit(true)}>Fit to screen</Button>
        {canFullscreen && (
          <Button type="button" size="sm" variant="secondary" className="max-sm:hidden" onClick={toggleFullscreen}>{fullscreen ? "Exit full screen" : "Full screen"}</Button>
        )}
        <Button ref={closeButton} type="button" size="sm" variant="secondary" className="max-sm:h-11 max-sm:px-4" onClick={close} aria-label="Close image">Close ✕</Button>
      </div>

      <div
        ref={stage}
        className="relative flex-1 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing"
        style={{ WebkitTouchCallout: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          // Touch has its own double tap (above).
          if (lastPointerType.current === "touch") return;
          if (Math.abs(scale - fitScale()) > 0.01) return fit(true);
          const c = fromCentre(e.clientX, e.clientY);
          zoomAt(1 / scale, c.x, c.y, true);
        }}
      >
        {/* Sized in real pixels and only moved by the transform: a picture scaled by a transform was drawn from
            stale tiles on phones, which left lines where its edges had been. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.url}
          alt={image.title ?? ""}
          draggable={false}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className={`absolute left-1/2 top-1/2 max-w-none will-change-transform ${smooth ? "transition-[transform,width,height] duration-200 ease-out motion-reduce:transition-none" : ""}`}
          style={{
            filter: image.blurred && !shown.has(image.url) ? "blur(28px)" : undefined,
            width: natural ? natural.w * scale : undefined,
            height: natural ? natural.h * scale : undefined,
            transform: `translate3d(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px), 0)`,
            visibility: natural ? "visible" : "hidden",
          }}
        />
        {!natural && <p className="absolute inset-0 flex items-center justify-center text-sm text-neutral-400">Loading...</p>}
        {natural && image.blurred && !shown.has(image.url) && (
          <button
            type="button"
            data-viewer-bar
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setShown((cur) => new Set(cur).add(image.url));
            }}
            className="absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl bg-gradient-to-b from-brand-400 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_6px_20px_-8px_rgb(232_38_94/0.7)] transition-all hover:from-brand-300 hover:to-brand-500 active:scale-95"
          >
            <EyeIcon className="h-[18px] w-[18px]" />
            Show image
          </button>
        )}
      </div>

      <div className="relative">
      {promptOpen && image.prompt && (
        <div
          role="region"
          aria-label="Prompt"
          className="absolute inset-x-3 bottom-full z-20 mx-auto mb-1 flex max-h-[45vh] max-w-3xl flex-col gap-2 rounded-2xl border border-neutral-700 bg-neutral-900/95 p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-neutral-50">Prompt</p>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(image.prompt as string);
                  show("Prompt copied");
                }}
              >
                Copy
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setPromptOpen(false)} aria-label="Close prompt">✕</Button>
            </div>
          </div>
          <p className="overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-neutral-300 select-text">{image.prompt}</p>
        </div>
      )}
      <div data-viewer-bar className="flex flex-wrap items-center justify-center gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-1 rounded-full border border-neutral-800 bg-neutral-900/90 px-2 py-1 shadow-lg max-sm:hidden">
          <Button type="button" size="sm" variant="ghost" onClick={() => zoomAt(0.8, 0, 0, true)} aria-label="Zoom out">−</Button>
          <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">{natural ? `${Math.round(scale * 100)}%` : ""}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => zoomAt(1.25, 0, 0, true)} aria-label="Zoom in">+</Button>
          {/* Desktop only: how to zoom with a touchpad or mouse (touch screens pinch, and the bar is hidden on phones). */}
          <span className="mx-1 inline-flex [@media(pointer:coarse)]:hidden">
            <InfoTip label="How to zoom">Pinch on the touchpad to zoom in and out. Scrolling with two fingers or the mouse wheel zooms too; which way depends on your scroll setting. Drag to move around; double-click to switch between fit and actual size.</InfoTip>
          </span>
        </div>
        {gallery && (
          <div data-viewer-bar className="flex items-center justify-center gap-1 max-sm:basis-full">
            <Button type="button" size="sm" variant="ghost" className="max-sm:h-11 max-sm:w-11 max-sm:text-lg" onClick={() => step(-1)} aria-label="Previous image">‹</Button>
            <span className="rounded-full border border-neutral-800 bg-neutral-900/90 px-3 py-1.5 text-xs tabular-nums text-neutral-300" aria-live="polite" title="Left and right arrow keys, or swipe">
              {Math.max(0, gallery.findIndex((x) => x.url === image.url)) + 1} / {gallery.length}
            </span>
            <Button type="button" size="sm" variant="ghost" className="max-sm:h-11 max-sm:w-11 max-sm:text-lg" onClick={() => step(1)} aria-label="Next image">›</Button>
          </div>
        )}
        {/* Always offered, on every preview: falls back to the shown image when there is no separate download address. */}
        <Button asChild size="sm" variant="secondary" className={action}>
          <DownloadLink href={image.downloadUrl ?? image.url} onFailed={() => show("Couldn't download this image. It may have been deleted.")}>Download</DownloadLink>
        </Button>
        <Button type="button" size="sm" variant="secondary" className={action} onClick={() => void copyImage([image.url, image.downloadUrl])}>
          Copy image
        </Button>
        {image.prompt && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className={action}
            onClick={async () => {
              await navigator.clipboard.writeText(image.prompt as string);
              show("Prompt copied");
            }}
          >
            Copy prompt
          </Button>
        )}
        {image.prompt && (
          <Button type="button" size="sm" variant="secondary" className={action} aria-expanded={promptOpen} onClick={() => setPromptOpen((o) => !o)}>
            {promptOpen ? "Hide prompt" : "View prompt"}
          </Button>
        )}
        {image.reference && (
          <Button type="button" size="sm" variant="secondary" className={`gap-1.5 ${action}`} disabled={unpinning} onClick={() => void unpinCurrent(image)}>
            <PinOff aria-hidden="true" className="h-4 w-4" />
            {unpinning ? "Unpinning…" : "Unpin"}
          </Button>
        )}
        {generationId && !pinKnown && <span aria-hidden="true" className={`h-8 w-16 animate-pulse rounded-lg bg-neutral-800 ${action}`} />}
        {generationId && pinCharacter && <PinToReferences key={generationId} generationId={generationId} characterId={pinCharacter} className="max-sm:min-w-[30%] max-sm:flex-1" buttonClassName="max-sm:h-11 max-sm:w-full" />}
        {generationId && (
          <Button type="button" size="sm" variant="secondary" className={`text-red-300 ${action}`} disabled={deleting} onClick={() => void deleteCurrent(image)}>
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        )}
        {generationId && info?.regen && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            // Not `disabled` while working: it stays bright so the spinner reads as progress (clicks are ignored).
            className={`gap-1.5 ${regenerating.has(generationId) ? "cursor-progress text-brand-200 ring-1 ring-brand-500/50" : ""} ${action}`}
            aria-disabled={regenerating.has(generationId)}
            aria-busy={regenerating.has(generationId)}
            title={`Run the same prompt and settings again as a new image${info.tokens ? ` (${info.tokens} tokens)` : ""}. This one stays.`}
            onClick={() => void regenerate(image)}
          >
            {regenerating.has(generationId) ? <Spinner className="h-4 w-4 text-brand-400" /> : <RefreshCw aria-hidden="true" className="h-4 w-4" />}
            {regenerating.has(generationId) ? "Regenerating…" : "Regenerate"}
          </Button>
        )}
        <Button type="button" size="sm" className={`gap-1.5 ${action}`} title="Edit this photo in Director" onClick={() => sendToEdit(image)}>
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit
        </Button>
        {image.generated && (
          <Button type="button" size="sm" className={action} onClick={() => sendToVariants(image)}>
            Variants
          </Button>
        )}
      </div>
      </div>
      {toast}
    </div>,
    document.body,
  );
}
