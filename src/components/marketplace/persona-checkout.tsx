"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { confirmBasePay, releaseCheckoutHold, reportBasePayWithoutOrder, startCheckout } from "@/app/(app)/billing/actions";
import { PayOptionList, payOptions, type PayOptionId } from "@/components/pay-options";
import { MARK } from "@/lib/brand-mark";
import { deviceId } from "@/lib/device-id";
import { TELEGRAM_GUIDE_PATH } from "@/lib/links";
import { formatPrice } from "@/lib/marketplace/view";
import { closeTab, openPayment, reserveTab } from "@/lib/payment-tab";
import { basePayAddress, basePayEnabled, basePayTestnet, usdcAmount } from "@/lib/payments/base-config";
import { PERSONA_HOLD_MINUTES, personaStars } from "@/lib/plans";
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
function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="255 655 1540 760" aria-hidden="true" className={cn("h-3.5 w-auto shrink-0 fill-white", className)}>
      <path d={MARK} />
    </svg>
  );
}

/** "Buy Nova · $149" on her page from the small breakpoint up; "Buy $149" on phones (the button shares the row with three round buttons) and on the small glowing button. */
function Label({ pill, name, price }: { pill: boolean; name: string; price: string }) {
  if (!pill) return <>Buy for {price}</>;
  return (
    <>
      <span className="sm:hidden">Buy {price}</span>
      <span className="max-sm:hidden">Buy {name} · {price}</span>
    </>
  );
}

/**
 * The branded Buy button. Clicking it shows the ways to pay (`payOptions`: Telegram Stars, crypto, and "Pay by card ·
 * Soon"). Choosing one holds her for this buyer for 15 minutes (reserve_persona) and opens the payment in a new tab;
 * the panel then shows a live countdown of the hold. She becomes theirs once the payment confirms.
 *
 * Where the list opens: on phones it always slides up as a bottom sheet. On wider screens, `inline` (her page) grows
 * the panel in place under the button and pushes the page down; otherwise (the dashboard's small trending card, which
 * clips its contents) it opens as a dialog in the middle of the screen.
 *
 * `look`: "pill" is the big pink button on her page; "glow" is the small glowing one on the dashboard's trending card.
 */
export function PersonaCheckout({
  listingId,
  name,
  priceCents,
  signedIn,
  look = "pill",
  inline = look === "pill",
  className,
  buttonClassName,
}: {
  listingId: string;
  name: string;
  priceCents: number;
  signedIn: boolean;
  look?: "glow" | "pill";
  /** On wider screens, open the list in place under the button (else as a dialog). Phones always get a bottom sheet. */
  inline?: boolean;
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<{ id: PayOptionId; text: string } | null>(null);
  const [bought, setBought] = useState(false);
  // Base's SDK, loaded when the panel opens so its popup can open straight from the tap (browsers block late popups).
  const baseSdk = useRef<typeof import("@base-org/account") | null>(null);
  const baseOn = basePayEnabled();
  const [error, setError] = useState<string>();
  const [held, setHeld] = useState<{ until: string; url: string; method: PayMethod } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const asSheet = !inline || phone;
  const close = useCallback(() => setOpen(false), []);
  const drag = useSheetDrag(close);
  const { left, text } = useCountdown(held?.until ?? null);
  const price = formatPrice(priceCents);
  const options = payOptions({ priceCents, stars: personaStars(priceCents), base: baseOn });
  const holdOn = !!held && left > 0;

  // Esc, or a click or tap outside, closes it (the hold stays; it is shown again when it reopens).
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

  useEffect(() => {
    if (open && baseOn && !baseSdk.current) import("@base-org/account").then((m) => (baseSdk.current = m)).catch(() => {});
  }, [open, baseOn]);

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
    if (method === "base") return payBase();
    setError(undefined);
    setBusy({ id: method, text: method === "telegram" ? "Opening Telegram..." : "Opening..." });
    // The tab is opened during the click itself; browsers block one opened after the wait below.
    const tab = reserveTab();
    const r = await startCheckout({ kind: "persona", listingId }, deviceId(), method);
    setBusy(null);
    if (!r.ok || !r.order.checkoutUrl) {
      closeTab(tab);
      return setError(r.ok ? "Couldn't open the payment. Try again." : r.error);
    }
    setHeld({ until: r.order.heldUntil ?? new Date(Date.now() + PERSONA_HOLD_MINUTES * 60_000).toISOString(), url: r.order.checkoutUrl, method });
    openPayment(tab, r.order.checkoutUrl);
  }

  /**
   * Base Pay: the popup opens at once (from the tap) while the order and her hold are made alongside it. Once paid,
   * the server checks the payment on Base and gives her to the buyer; this asks again every few seconds until it has.
   */
  async function payBase() {
    const to = basePayAddress();
    if (!to) return;
    setError(undefined);
    setBusy({ id: "base", text: "Confirm in the Base popup..." });
    const sdk = baseSdk.current ?? (await import("@base-org/account"));
    const paying = sdk.pay({ amount: usdcAmount(priceCents), to, testnet: basePayTestnet(), telemetry: false });
    const ordering = startCheckout({ kind: "persona", listingId }, deviceId(), "base");
    let paymentId: string;
    try {
      paymentId = (await paying).id;
    } catch {
      const r = await ordering;
      if (r.ok) void releaseCheckoutHold(listingId);
      setBusy(null);
      return setError(r.ok ? "Payment cancelled. Nothing was charged." : r.error);
    }
    const r = await ordering;
    if (!r.ok) {
      setBusy(null);
      void reportBasePayWithoutOrder(paymentId, `${name} (${price})`);
      return setError(`${r.error} Your payment went through, so the team has been told and will refund it.`);
    }
    setBusy({ id: "base", text: "Confirming on Base..." });
    for (let i = 0; i < 20; i++) {
      const c = await confirmBasePay(r.order.orderId, paymentId);
      if (c.state === "paid") {
        setBusy(null);
        return setBought(true);
      }
      if (c.state === "failed") {
        setBusy(null);
        return setError(c.message);
      }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    setBusy(null);
    setError("Your payment is still confirming on Base. She'll be on your Characters page once it does; if not in a few minutes, contact support.");
  }

  async function cancel() {
    setHeld(null);
    setOpen(false);
    await releaseCheckoutHold(listingId);
  }

  const trigger = cn(
    look === "glow"
      ? "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[linear-gradient(90deg,#ff5fa2,#f92776)] px-4 py-2 text-sm font-extrabold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25),0_0_22px_4px_rgb(249_39_118/0.7),0_0_50px_8px_rgb(249_39_118/0.3)] transition hover:brightness-110 active:scale-95"
      : "flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(90deg,#ff5fa2,#f92776)] px-4 sm:gap-2.5 sm:px-6 text-[15px] font-extrabold text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25),0_0_24px_2px_rgb(249_39_118/0.45),0_12px_32px_-12px_rgb(249_39_118/0.9)] transition-all hover:brightness-110 active:scale-[0.98]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
    buttonClassName,
  );

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/marketplace/${listingId}`)}`} className={cn(trigger, className)}>
        {look === "pill" && <Mark />}
        <span className="truncate"><Label pill={look === "pill"} name={name} price={price} /></span>
      </Link>
    );
  }

  const body = bought ? (
    <div className="flex flex-col gap-2 p-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Paid with Base</p>
      <p className="font-poster text-4xl uppercase leading-none text-white">{name} is yours</p>
      <p className="text-sm leading-relaxed text-neutral-300">Her full sheets, reference photos and profile are now on your Characters page.</p>
      <Link href="/characters?bought=1" className="rounded-xl bg-white px-3 py-2.5 text-center text-sm font-bold text-neutral-950 hover:bg-neutral-200">
        Open Characters
      </Link>
    </div>
  ) : holdOn ? (
    <div className="flex flex-col gap-2 p-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Held for you</p>
      <p className="font-poster text-5xl leading-none tabular-nums text-white" aria-live="off">{text}</p>
      <p className="text-sm leading-relaxed text-neutral-300">
        {name} is yours to buy for the next {Math.ceil(left / 60)} min while you pay in the {held!.method === "telegram" ? "Telegram" : "crypto"} tab. Nobody else can buy her until then.
      </p>
      <a href={held!.url} target="_blank" rel="noreferrer" className="rounded-xl bg-white px-3 py-2.5 text-center text-sm font-bold text-neutral-950 hover:bg-neutral-200">
        Open the payment again
      </a>
      <p className="text-xs leading-relaxed text-neutral-500">Once it confirms she appears on your Characters page (crypto can take a few minutes).</p>
      <button type="button" onClick={cancel} className="w-fit text-xs font-medium text-neutral-400 underline-offset-4 hover:text-neutral-200 hover:underline">
        Cancel and let her go
      </button>
    </div>
  ) : (
    <>
      <div className="flex items-baseline justify-between gap-3 px-2 pb-2 pt-1">
        <p className="whitespace-nowrap text-[13px] font-bold text-neutral-200">Choose how to pay</p>
        <p className="whitespace-nowrap text-xs text-neutral-500">Held for you · {PERSONA_HOLD_MINUTES} min</p>
      </div>
      {held && left === 0 && <p className="mx-2 mb-2 rounded-lg bg-amber-400/10 px-2 py-1.5 text-xs text-amber-200">Your hold ended. Choose again to hold her for another {PERSONA_HOLD_MINUTES} minutes.</p>}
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
          aria-label={`Buy ${name}`}
          style={drag.style}
          className="relative mx-auto max-h-[86dvh] w-full max-w-md overflow-y-auto overscroll-contain border border-neutral-800 bg-neutral-900 px-3 max-sm:animate-sheet-up max-sm:rounded-t-[1.75rem] max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:animate-pop-in sm:rounded-[1.75rem] sm:pb-3 sm:shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
        >
          {/* The grab bar: pull it down to close. */}
          <div {...drag.handle} aria-hidden="true" className="flex cursor-grab justify-center pb-1 pt-2.5 sm:hidden">
            <span className="h-1 w-10 rounded-full bg-neutral-700" />
          </div>
          <div className="flex items-center justify-between gap-3 px-2 pb-3 pt-1 sm:pt-4">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold text-neutral-50">Buy {name}</p>
              <p className="text-xs text-neutral-400">One of a kind · {price}</p>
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
    <div role="dialog" aria-label={`Buy ${name}`} className="mt-2 animate-pop-in rounded-2xl border border-neutral-800 bg-neutral-900/80 p-2 text-left">
      {body}
    </div>
  );

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={holdOn ? `${name} is held for you, ${text} left` : `Buy ${name} for ${price}`} onClick={() => setOpen((o) => !o)} className={trigger}>
        {look === "pill" && <Mark />}
        <span className="truncate">{bought ? `${name} is yours` : holdOn ? `Held · ${text}` : <Label pill={look === "pill"} name={name} price={price} />}</span>
        <ChevronDown aria-hidden="true" className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180", look === "glow" && "h-3.5 w-3.5")} />
      </button>
      {panel}
    </div>
  );
}
