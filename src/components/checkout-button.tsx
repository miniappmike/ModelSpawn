"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { releaseCheckoutHold, startCheckout } from "@/app/(app)/billing/actions";
import { MethodIcons, PayOptionList, payOptions, type PayOptionId } from "@/components/pay-options";
import { MARK } from "@/lib/brand-mark";
import { deviceId } from "@/lib/device-id";
import { TELEGRAM_GUIDE_PATH } from "@/lib/links";
import type { OrderInput } from "@/lib/orders";
import { closeTab, openPayment, reserveTab } from "@/lib/payment-tab";
import { useBasePay } from "@/lib/payments/use-base-pay";
import { checkPaymentsNow, watchPayments } from "@/lib/payment-watch";
import { PERSONA_HOLD_MINUTES } from "@/lib/plans";
import type { PayMethod } from "@/lib/payments/methods";
import { useSheetDrag } from "@/lib/sheet-drag";
import { cn } from "@/lib/utils";

/** "14:59" until the hold ends; "0:00" after. */
function useCountdown(until: string | null): { left: number; text: string } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  const left = until ? Math.max(0, Math.round((new Date(until).getTime() - now) / 1000)) : 0;
  return { left, text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` };
}

/** True on a phone-width screen (under the small breakpoint). */
function usePhone(): boolean {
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

/** The ModelSpawn "m" in white, for the Buy button. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="255 655 1540 760" aria-hidden="true" className={cn("h-3.5 w-auto shrink-0 fill-white", className)}>
      <path d={MARK} />
    </svg>
  );
}

const PILL =
  "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(90deg,#ff5fa2,#f92776)] px-4 text-[15px] font-extrabold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25),0_0_24px_2px_rgb(249_39_118/0.45),0_12px_32px_-12px_rgb(249_39_118/0.9)] transition-all hover:brightness-110 active:scale-[0.98] sm:gap-2.5 sm:px-6";
const GLOW =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[linear-gradient(90deg,#ff5fa2,#f92776)] px-4 py-2 text-sm font-extrabold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25),0_0_22px_4px_rgb(249_39_118/0.7),0_0_50px_8px_rgb(249_39_118/0.3)] transition hover:brightness-110 active:scale-95";
/** A quieter version of the pill for a grid of cards (token packs): pink only on the featured one. */
const SOFT =
  "flex h-11 w-full items-center justify-center gap-2 rounded-full border border-neutral-700 bg-neutral-800/80 px-4 text-sm font-extrabold text-white transition-all hover:border-neutral-500 hover:bg-neutral-800 active:scale-[0.98]";

export interface CheckoutSuccess {
  title: string;
  body: string;
  href?: string;
  hrefLabel?: string;
}

/**
 * The branded Buy button, for anything the site sells (a persona, a token pack, Pro). Clicking it shows the ways to
 * pay (`payOptions`: USDC on Base when set up, Telegram Stars, other crypto, and "Pay by card · Soon"), each with its
 * badges and an (i) tip. Base pays in a popup right here (`useBasePay`); Telegram and crypto open in a new tab.
 *
 * Where the list opens: on phones it always slides up as a bottom sheet. On wider screens `inline` grows the panel in
 * place under the button and pushes the page down; otherwise it opens as a dialog in the middle of the screen (for a
 * button inside a small card).
 *
 * `hold`: a persona. Choosing a method holds her for this buyer for 15 minutes (reserve_persona), and the panel shows
 * a live countdown while they pay in the other tab.
 */
export function CheckoutButton({
  input,
  priceCents,
  stars,
  title,
  subtitle,
  note,
  label,
  ariaLabel,
  pro = false,
  look = "pill",
  inline = true,
  icons = false,
  hold,
  success,
  onPaid,
  signInHref,
  className,
  buttonClassName,
}: {
  input: OrderInput;
  priceCents: number;
  stars: number;
  /** The panel's heading ("Buy Nova", "Buy 525 tokens"). */
  title: string;
  /** Under the heading ("One of a kind · $149"). */
  subtitle: string;
  /** Beside "Choose how to pay" ("Held for you · 15 min"). */
  note?: string;
  /** The button's text. */
  label: React.ReactNode;
  ariaLabel: string;
  /** Pro wording: Telegram renews monthly, the others are 30 days. */
  pro?: boolean;
  look?: "pill" | "glow" | "soft";
  inline?: boolean;
  /** A small row of the methods' icons under the button. */
  icons?: boolean;
  /** A persona: her name, for the hold countdown. */
  hold?: { listingId: string; name: string };
  /** What the panel says once a Base payment is delivered. */
  success: CheckoutSuccess;
  onPaid?: () => void;
  /** Not signed in: the button is a link here instead. */
  signInHref?: string;
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<{ id: PayOptionId; text: string } | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  // Telegram or crypto opened in another tab: its link (to open again) and, for a persona, when her hold ends.
  const [opened, setOpened] = useState<{ url: string; method: PayMethod; until: string | null } | null>(null);
  // Base Pay: its SDK is loaded when the panel opens, so the popup can open straight from the tap.
  const basePay = useBasePay();
  const wrap = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const asSheet = !inline || phone;
  const close = useCallback(() => setOpen(false), []);
  const drag = useSheetDrag(close);
  const { left, text } = useCountdown(opened?.until ?? null);
  const options = payOptions({ priceCents, stars, base: basePay.enabled, pro });
  const holdOn = !!hold && !!opened?.until && left > 0;

  // Esc, or a click or tap outside, closes it (a hold stays; it is shown again when it reopens).
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !sheetRef.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const { preload } = basePay;
  useEffect(() => {
    if (open) preload();
  }, [open, preload]);

  // While the sheet is up the page behind stays put, and the dock steps aside (see MobileDock).
  useEffect(() => {
    if (!open || !asSheet) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("sheet-open");
    return () => {
      document.body.style.overflow = before;
      document.documentElement.classList.remove("sheet-open");
    };
  }, [open, asSheet]);

  async function pay(method: PayMethod) {
    setError(undefined);
    if (method === "base") {
      const r = await basePay.run({ input, cents: priceCents, what: title, onStage: (t) => setBusy({ id: "base", text: t }) });
      setBusy(null);
      if (!r.ok) return setError(r.error);
      onPaid?.();
      // Tokens and Pro are announced by the Payment confirmed pop-up; a persona keeps its own message here.
      if (input.kind !== "persona") {
        setOpen(false);
        checkPaymentsNow();
        return;
      }
      setDone(true);
      return;
    }
    setBusy({ id: method, text: method === "telegram" ? "Opening Telegram..." : "Opening..." });
    // The tab is opened during the click itself; browsers block one opened after the wait below.
    const tab = reserveTab();
    const r = await startCheckout(input, deviceId(), method);
    setBusy(null);
    if (!r.ok || !r.order.checkoutUrl) {
      closeTab(tab);
      return setError(r.ok ? "Couldn't open the payment. Try again." : r.error);
    }
    const until = hold ? (r.order.heldUntil ?? new Date(Date.now() + PERSONA_HOLD_MINUTES * 60_000).toISOString()) : null;
    setOpened({ url: r.order.checkoutUrl, method, until });
    openPayment(tab, r.order.checkoutUrl);
    // The pop-up looks for the payment while it is made in the other tab (tokens and Pro only).
    if (input.kind !== "persona") watchPayments();
  }

  async function cancelHold() {
    setOpened(null);
    setOpen(false);
    if (hold) await releaseCheckoutHold(hold.listingId);
  }

  const trigger = cn(look === "glow" ? GLOW : look === "soft" ? SOFT : PILL, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70", buttonClassName);

  if (signInHref) {
    return (
      <div className={className}>
        <Link href={signInHref} className={trigger}>
          {look !== "glow" && <Mark />}
          <span className="truncate">{label}</span>
        </Link>
        {icons && <MethodIcons options={options} className="mt-2.5" />}
      </div>
    );
  }

  const tabName = opened?.method === "telegram" ? "Telegram" : "crypto";
  const body = done ? (
    <div className="flex flex-col gap-2 p-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Paid with Base</p>
      <p className="font-poster text-4xl uppercase leading-none text-white">{success.title}</p>
      <p className="text-sm leading-relaxed text-neutral-300">{success.body}</p>
      {success.href && (
        <Link href={success.href} className="rounded-xl bg-white px-3 py-2.5 text-center text-sm font-bold text-neutral-950 hover:bg-neutral-200">
          {success.hrefLabel}
        </Link>
      )}
    </div>
  ) : holdOn ? (
    <div className="flex flex-col gap-2 p-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Held for you</p>
      <p className="font-poster text-5xl leading-none tabular-nums text-white" aria-live="off">{text}</p>
      <p className="text-sm leading-relaxed text-neutral-300">
        {hold!.name} is yours to buy for the next {Math.ceil(left / 60)} min while you pay in the {tabName} tab. Nobody else can buy her until then.
      </p>
      <a href={opened!.url} target="_blank" rel="noreferrer" className="rounded-xl bg-white px-3 py-2.5 text-center text-sm font-bold text-neutral-950 hover:bg-neutral-200">
        Open the payment again
      </a>
      <p className="text-xs leading-relaxed text-neutral-500">Once it confirms she appears on your Characters page (crypto can take a few minutes).</p>
      <button type="button" onClick={cancelHold} className="w-fit text-xs font-medium text-neutral-400 underline-offset-4 hover:text-neutral-200 hover:underline">
        Cancel and let her go
      </button>
    </div>
  ) : (
    <>
      <div className="flex items-baseline justify-between gap-3 px-2 pb-2 pt-1">
        <p className="whitespace-nowrap text-[13px] font-bold text-neutral-200">Choose how to pay</p>
        {note && <p className="truncate text-xs text-neutral-500">{note}</p>}
      </div>
      {hold && opened?.until && left === 0 && (
        <p className="mx-2 mb-2 rounded-lg bg-amber-400/10 px-2 py-1.5 text-xs text-amber-200">Your hold ended. Choose again to hold her for another {PERSONA_HOLD_MINUTES} minutes.</p>
      )}
      {!hold && opened && (
        <p role="status" className="mx-2 mb-2 rounded-lg bg-emerald-400/10 px-2.5 py-2 text-xs leading-relaxed text-emerald-200">
          The payment opened in a new tab. It&apos;s added as soon as it confirms (crypto can take a few minutes), and a confirmation pops up here when it does.{" "}
          <a href={opened.url} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">
            Open it again
          </a>
        </p>
      )}
      <PayOptionList options={options} busy={busy} onPick={pay} />
      {error && <p role="alert" className="px-2 pt-2 text-xs text-red-400">{error}</p>}
      <Link href={TELEGRAM_GUIDE_PATH} target="_blank" className="block px-2 pt-2 text-xs font-medium text-[#7cc9f0] underline-offset-4 hover:underline">
        Short on Stars? How to pay with Telegram
      </Link>
    </>
  );

  const panel = !open ? null : asSheet ? (
    // Drawn on the page body, so nothing on the page (a transform, a clip) can box it in.
    createPortal(
      <div className="fixed inset-0 z-[70] flex flex-col justify-end sm:items-center sm:justify-center sm:p-6">
        <div aria-hidden="true" onClick={close} className="absolute inset-0 animate-fade-in bg-black/65 backdrop-blur-[2px]" />
        <div
          ref={sheetRef}
          role="dialog"
          aria-label={title}
          style={drag.style}
          className="relative mx-auto max-h-[86dvh] w-full max-w-md overflow-y-auto overscroll-contain border border-neutral-800 bg-neutral-900 px-3 text-left max-sm:animate-sheet-up max-sm:rounded-t-[1.75rem] max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:animate-pop-in sm:rounded-[1.75rem] sm:pb-3 sm:shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
        >
          {/* The grab bar: pull it down to close. */}
          <div {...drag.handle} aria-hidden="true" className="flex cursor-grab justify-center pb-1 pt-2.5 sm:hidden">
            <span className="h-1 w-10 rounded-full bg-neutral-700" />
          </div>
          <div className="flex items-center justify-between gap-3 px-2 pb-3 pt-1 sm:pt-4">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold text-neutral-50">{title}</p>
              <p className="text-xs text-neutral-400">{subtitle}</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-800 text-neutral-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          {body}
        </div>
      </div>,
      document.body,
    )
  ) : (
    <div role="dialog" aria-label={title} className="mt-2 animate-pop-in rounded-2xl border border-neutral-800 bg-neutral-900/80 p-2 text-left">
      {body}
    </div>
  );

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={holdOn ? `${hold!.name} is held for you, ${text} left` : ariaLabel}
        onClick={() => setOpen((o) => !o)}
        className={trigger}
      >
        {look !== "glow" && <Mark />}
        <span className="truncate">{done ? success.title : holdOn ? `Held · ${text}` : label}</span>
        <ChevronDown aria-hidden="true" className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180", look === "glow" && "h-3.5 w-3.5")} />
      </button>
      {icons && !open && <MethodIcons options={options} className="mt-2.5" />}
      {panel}
    </div>
  );
}
