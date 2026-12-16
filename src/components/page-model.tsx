"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app-context";
import { MobileSheet } from "@/components/mobile-sheet";
import { MODEL_REFUSED_EVENT, usePageModelChoice, type ModelRefused } from "@/lib/page-model";
import { modelLabel, type QuickKind } from "@/lib/quick-models";
import { cn } from "@/lib/utils";

/** Pages that make images: their Image model button. */
const IMAGE_PAGES = [/^\/inject/, /^\/variants/, /^\/director/, /^\/likeness/, /^\/reference-sheet/, /^\/art-to-real/, /^\/ugc/];
/** Pages that write prompts or read photos with the text model: their Text model button. */
const TEXT_PAGES = [/^\/inject/, /^\/variants/, /^\/director/, /^\/likeness/, /^\/art-to-real/, /^\/ugc/];

const ImageIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("fill-none stroke-current", className)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-5 4 4 3-3 4 4" /></svg>
);
const TextIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("fill-none stroke-current", className)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19h4L19 9l-4-4L5 15z" /><path d="m13 7 4 4" /></svg>
);
const KindIcon = ({ kind, small }: { kind: QuickKind; small?: boolean }) => (
  <span className={cn("flex shrink-0 items-center justify-center rounded-lg", small ? "h-7 w-7" : "h-8 w-8", kind === "image" ? "bg-brand-500/15 text-brand-300" : "bg-iris-500/15 text-iris-300")}>
    {kind === "image" ? <ImageIcon className="h-4 w-4" /> : <TextIcon className="h-4 w-4" />}
  </span>
);

function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(max-width: 639px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

/**
 * At the top of each tool page: Image model and Text model buttons that switch the model for this page only. The
 * options come from Settings (own keys) or Admin → AI models (tokens); a button shows only with two or more to pick
 * from. Replaces the old typed "Image model for this page" box.
 */
export function PageModelBox() {
  const path = usePathname();
  const kinds: QuickKind[] = [...(IMAGE_PAGES.some((re) => re.test(path)) ? ["image" as const] : []), ...(TEXT_PAGES.some((re) => re.test(path)) ? ["text" as const] : [])];
  if (!kinds.length) return null;
  return (
    <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6 sm:pt-5 2xl:max-w-[88rem] max-sm:pt-2 empty:hidden">
      <ModelSwitch kinds={kinds} />
    </div>
  );
}

/**
 * The Image model / Text model buttons themselves, for a page or pop-up that isn't matched by path above (the Vibes shoot
 * pop-up, the Library's Prompts tab). `layer` lifts the phone sheet above a pop-up.
 */
export function ModelSwitch({ kinds: want, layer, className }: { kinds: QuickKind[]; layer?: string; className?: string }) {
  const image = usePageModelChoice("image");
  const text = usePageModelChoice("text");
  const [open, setOpen] = useState<QuickKind | null>(null);
  const phone = usePhone();
  const kinds = want.filter((k) => (k === "image" ? image : text).options.length > 1);
  if (!kinds.length) return null;
  return (
    <>
      <div className={cn("flex items-center justify-end gap-2 max-sm:gap-2", className)}>
        <span className="mr-1 text-sm text-neutral-500 max-sm:hidden">Models</span>
        {kinds.map((k) => (
          <ModelButton key={k} kind={k} choice={k === "image" ? image : text} open={open === k} onOpen={(v) => setOpen(v ? k : null)} phone={phone} />
        ))}
      </div>
      {phone && open && (
        <MobileSheet open onClose={() => setOpen(null)} title="Models for this page" className="panel p-4" layer={layer}>
          {kinds.length > 1 && (
            <div role="tablist" aria-label="Model type" className="mb-3 flex rounded-xl border border-neutral-800 bg-neutral-950 p-1">
              {kinds.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={open === k} onClick={() => setOpen(k)} className={cn("h-10 flex-1 rounded-lg text-sm font-semibold transition-colors", open === k ? "bg-brand-500 text-white" : "text-neutral-400")}>
                  {k === "image" ? "Image" : "Text"}
                </button>
              ))}
            </div>
          )}
          <ModelList kind={open} choice={open === "image" ? image : text} onPicked={() => setOpen(null)} />
        </MobileSheet>
      )}
    </>
  );
}

type Choice = ReturnType<typeof usePageModelChoice>;

function ModelButton({ kind, choice, open, onOpen, phone }: { kind: QuickKind; choice: Choice; open: boolean; onOpen: (v: boolean) => void; phone: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || phone) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && onOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && onOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open, phone, onOpen]);
  const label = kind === "image" ? "Image model" : "Text model";
  return (
    <div ref={box} className="relative max-sm:min-w-0 max-sm:flex-1">
      <button
        type="button"
        onClick={() => onOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "flex h-11 w-full items-center gap-2 rounded-xl border bg-neutral-900 pl-1.5 pr-2.5 text-left transition-colors hover:border-neutral-600 max-sm:h-12",
          open ? "border-brand-500 ring-3 ring-brand-500/20" : choice.value ? "border-iris-500/60 bg-iris-500/[0.08]" : "border-neutral-700/80",
        )}
      >
        <KindIcon kind={kind} small />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[11px] text-neutral-400">{label}{choice.value ? " · this page" : ""}</span>
          <span className="truncate text-sm font-semibold text-neutral-50">{modelLabel(choice.chosen)}</span>
        </span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className={cn("h-4 w-4 shrink-0 fill-none stroke-current text-neutral-400 transition-transform max-sm:hidden", open && "rotate-180")} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 8 4 4 4-4" /></svg>
      </button>
      {open && !phone && (
        <div role="dialog" aria-label={label} className="absolute right-0 top-[calc(100%+0.5rem)] z-40 w-[23rem] animate-pop-in rounded-2xl border border-neutral-700 bg-neutral-900/98 p-2 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.95),0_0_0_1px_rgb(232_38_94/0.15),0_0_50px_-25px_rgb(232_38_94/0.6)] backdrop-blur-xl">
          <div className="flex items-center justify-between px-2.5 pb-2 pt-1.5 text-xs text-neutral-400">
            <span className="font-display text-sm font-bold text-neutral-50">{label}</span>
            for this page
          </div>
          <ModelList kind={kind} choice={choice} onPicked={() => onOpen(false)} />
        </div>
      )}
    </div>
  );
}

function ModelList({ kind, choice, onPicked }: { kind: QuickKind; choice: Choice; onPicked: () => void }) {
  const own = useApp().models?.imageSource === "own" || kind === "text";
  return (
    <>
      <div role="radiogroup" aria-label={kind === "image" ? "Image model" : "Text model"} className="flex flex-col gap-1">
        {choice.options.map((id, i) => {
          const on = id === choice.chosen;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                choice.set(i === 0 ? "" : id);
                onPicked();
              }}
              className={cn("flex min-h-14 items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", on ? "bg-brand-500/10 ring-1 ring-brand-500/45" : "hover:bg-neutral-800/70")}
            >
              <span className={cn("h-[18px] w-[18px] shrink-0 rounded-full border-2", on ? "border-brand-500 bg-[radial-gradient(circle,var(--color-brand-500)_0_4px,transparent_5px)]" : "border-neutral-600")} />
              <KindIcon kind={kind} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-neutral-50">
                  {modelLabel(id)}
                  {i === 0 && <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[11px] font-semibold text-brand-300 ring-1 ring-brand-500/40">Default</span>}
                </span>
                <span className="block truncate font-mono text-xs text-neutral-500">{id}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-neutral-800 px-2.5 pb-1 pt-2.5 text-sm">
        {choice.value ? (
          <button type="button" onClick={() => { choice.set(""); onPicked(); }} className="font-semibold text-brand-300 hover:text-brand-200">Back to default</button>
        ) : (
          <span className="text-xs text-neutral-500">{own ? "Just for this page." : "Same tokens per image on every model."}</span>
        )}
        {own && <Link href="/settings/api-keys#models" className="font-semibold text-brand-300 hover:text-brand-200">Manage models</Link>}
      </div>
    </>
  );
}

/** A big, persistent notice when SpicyAPI refuses the image model. Stays until closed. */
export function ModelRefusedToast() {
  const [refused, setRefused] = useState<ModelRefused | null>(null);
  useEffect(() => {
    const on = (e: Event) => setRefused((e as CustomEvent<ModelRefused>).detail);
    window.addEventListener(MODEL_REFUSED_EVENT, on);
    return () => window.removeEventListener(MODEL_REFUSED_EVENT, on);
  }, []);
  if (!refused) return null;
  const notAllowed = refused.reason === "model_not_allowed";
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-8 z-[60] flex justify-center px-4 max-sm:bottom-[calc(var(--dock-clear)+0.75rem)]">
      <div
        role="alert"
        className="pointer-events-auto relative w-full max-w-lg animate-pop-in overflow-hidden rounded-2xl border border-brand-500/50 bg-neutral-900/95 p-5 pr-12 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.95),0_0_0_1px_rgb(232_38_94/0.2),0_0_60px_-20px_rgb(232_38_94/0.6)] backdrop-blur-xl"
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-500 via-brand-400 to-iris-500" />
        <button
          type="button"
          onClick={() => setRefused(null)}
          aria-label="Close"
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
        </button>
        <p className="font-display text-2xl font-extrabold text-neutral-50 max-sm:text-xl">{notAllowed ? "Key Doesn't Allow Model" : "Model Not Found"}</p>
        {refused.model && <p className="mt-1 break-all font-mono text-sm text-brand-300">{refused.model}</p>}
        <p className="mt-2 text-sm leading-relaxed text-neutral-300">
          {notAllowed
            ? "Your SpicyAPI key isn't allowed to use this model. Add it to the key's Allowed models on SpicyAPI, or pick another model with the Image model button."
            : "SpicyAPI doesn't have a model with this ID. Check the ID in Settings, or pick another model with the Image model button."}
        </p>
      </div>
    </div>
  );
}
