"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import { getMyReceipts } from "@/app/(app)/billing/actions";
import { LocalTime } from "@/components/local-time";
import { ProGem } from "@/components/pro-badge";
import { TokenIcon } from "@/components/token-icon";
import { MARK } from "@/lib/brand-mark";
import { PAYMENT_CHECK_EVENT, stopWatching, watchPayments, watching } from "@/lib/payment-watch";
import { dollars, methodLabel, orderCode, unseenReceipts, type Receipt } from "@/lib/receipts";
import { useSheetDrag } from "@/lib/sheet-drag";

const SEEN_KEY = "ms.receiptsSeen";
const POLL_MS = 5000;

function seenIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function markSeen(ids: string[]) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...ids, ...seenIds()])].slice(0, 50)));
  } catch {
    // Private window: it could show once more after a reload, which is harmless.
  }
}

type Shown = { receipt: Receipt; balance: number | null; proUntil: string | null };

/**
 * The Payment confirmed pop-up ("the pass"), mounted once for signed-in pages. After a token pack or Pro is paid, by any
 * method, it shows what was added as a pink ticket: the tokens (and any bonus) or the Pro pass and its end date, what
 * was paid and how, the order number, and the balance now. A centred dialog on wider screens, a bottom sheet on phones.
 *
 * It only asks the server while a payment is under way (see payment-watch.ts) or when the page opens from a payment's
 * return link (`?paid=1`, which starts watching). Each order is announced once per browser, and only within two hours of being paid.
 */
export function PaymentConfirmed() {
  const router = useRouter();
  const [shown, setShown] = useState<Shown | null>(null);
  const busy = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setShown(null), []);
  const drag = useSheetDrag(close);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await getMyReceipts();
      if (!r) return;
      const fresh = unseenReceipts(r.receipts, seenIds());
      if (!fresh.length) return;
      markSeen(fresh.map((x) => x.id));
      stopWatching();
      setShown({ receipt: fresh[0], balance: r.balance, proUntil: r.proUntil });
      // The header's token count and Pro badge catch up.
      router.refresh();
    } finally {
      busy.current = false;
    }
  }, [router]);

  // When to ask: told to (a payment just finished or started), back from a payment page, and every few seconds while
  // a payment is being watched and this page is on screen.
  useEffect(() => {
    const onEvent = () => void check();
    const onShow = () => document.visibilityState === "visible" && watching() && void check();
    window.addEventListener(PAYMENT_CHECK_EVENT, onEvent);
    window.addEventListener("focus", onShow);
    document.addEventListener("visibilitychange", onShow);
    // Back from a crypto payment page: the payment may still be confirming, so keep looking for a while.
    if (new URLSearchParams(location.search).has("paid")) watchPayments();
    else if (watching()) void check();
    const t = setInterval(onShow, POLL_MS);
    return () => {
      window.removeEventListener(PAYMENT_CHECK_EVENT, onEvent);
      window.removeEventListener("focus", onShow);
      document.removeEventListener("visibilitychange", onShow);
      clearInterval(t);
    };
  }, [check]);

  useEffect(() => {
    if (!shown) return;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setShown(null);
    window.addEventListener("keydown", key);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("sheet-open");
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = before;
      document.documentElement.classList.remove("sheet-open");
    };
  }, [shown]);

  if (!shown) return null;
  return createPortal(<PassDialog {...shown} onClose={close} panelRef={panel} drag={drag} />, document.body);
}

/** The pop-up itself; also used as-is by the preview page. */
export function PassDialog({
  receipt,
  balance,
  proUntil,
  onClose,
  panelRef,
  drag,
}: Shown & { onClose: () => void; panelRef?: React.Ref<HTMLDivElement>; drag?: ReturnType<typeof useSheetDrag> }) {
  const pro = receipt.kind === "pro";
  const telegram = receipt.provider === "telegram";
  const paid = telegram && receipt.amountStars ? methodLabel("telegram", receipt.amountStars) : `${dollars(receipt.amountCents)} · ${methodLabel(receipt.provider)}`;
  const date = (iso: string | null) => <LocalTime iso={iso} o={{ dateStyle: "medium" }} />;

  return (
    <div className="fixed inset-0 z-[75] flex flex-col justify-end sm:items-center sm:justify-center sm:p-6">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 animate-fade-in bg-black/75 backdrop-blur-sm" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pass-title"
        style={drag?.style}
        className="relative mx-auto max-h-[92dvh] w-full max-w-[26rem] overflow-y-auto overscroll-contain border border-neutral-700/70 bg-neutral-900 px-[1.125rem] pt-2 text-left outline-none shadow-[0_40px_120px_-30px_rgb(0_0_0/0.95),inset_0_1px_0_rgb(255_255_255/0.06)] max-sm:animate-sheet-up max-sm:rounded-t-[1.75rem] max-sm:border-b-0 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:animate-pop-in sm:rounded-[1.75rem] sm:px-[1.375rem] sm:pb-[1.375rem] sm:pt-[1.375rem]"
      >
        <div {...drag?.handle} aria-hidden="true" className="flex cursor-grab justify-center pb-3 pt-0.5 sm:hidden">
          <span className="h-1.5 w-10 rounded-full bg-neutral-600" />
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-4 top-5 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700/80 bg-neutral-800/80 text-neutral-300 transition-colors hover:bg-neutral-700 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 sm:top-4"
        >
          <X aria-hidden="true" className="h-[18px] w-[18px]" />
        </button>

        <div className="mb-4 flex items-center gap-2.5 pr-12">
          <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/15 text-emerald-300">
            <Check aria-hidden="true" strokeWidth={3} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 id="pass-title" className="font-display text-[19px] font-extrabold leading-tight text-neutral-50">{pro ? "You're Pro" : "Payment confirmed"}</h2>
            <p className="text-[13px] text-neutral-400">
              {pro ? "Payment confirmed. Here's your pass." : "Here's your top-up."}{" "}
              <Link href="/ledger" onClick={onClose} className="text-brand-300 underline-offset-2 hover:underline">
                It&apos;s in your Ledger
              </Link>
              .
            </p>
          </div>
        </div>

        {/* The ticket: a glossy pink top, a tear line, and the details underneath. */}
        <div className="relative overflow-hidden rounded-[1.375rem] drop-shadow-[0_18px_30px_rgb(249_39_118/0.35)]">
          <div className="relative overflow-hidden bg-[radial-gradient(140%_120%_at_15%_0%,#ff8fc0_0%,#ff5fa2_28%,#f92776_58%,#a21541_100%)] px-[1.375rem] pb-[1.375rem] pt-5 text-white">
            <svg viewBox="255 655 1540 760" aria-hidden="true" className="absolute -bottom-8 -right-10 w-[16rem] fill-white opacity-[0.16]">
              <path d={MARK} />
            </svg>
            <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(115deg,transparent_30%,rgb(255_255_255/0.22)_45%,transparent_60%)]" />
            <div className="relative flex items-center justify-between gap-3">
              <span className="font-poster text-xl tracking-[0.04em] opacity-95">ModelSpawn · {pro ? "Pro pass" : "Token top-up"}</span>
              {pro ? (
                <ProGem glow={false} className="h-[34px] w-[34px]" />
              ) : (
                <span className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] border border-white/35 bg-white/[0.18]">
                  <TokenIcon tone="solid" className="h-[18px] w-[18px] text-white" />
                </span>
              )}
            </div>
            {pro ? (
              <>
                <p className="relative mt-3.5 font-display text-[2.5rem] font-black italic leading-none sm:text-[2.75rem]">PRO</p>
                <p className="relative mt-1.5 text-sm font-semibold opacity-90">{proUntil ? <>Active · valid until {date(proUntil)}</> : "Active for 30 days"}</p>
                <div className="relative mt-3.5 flex flex-wrap gap-1.5">
                  {["No daily limits on prompts or images", "Own API keys", "Unlimited characters"].map((t) => (
                    <span key={t} className="rounded-full border border-white/30 bg-white/[0.18] px-2.5 py-0.5 text-[11.5px] font-semibold">{t}</span>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="relative mt-3 flex items-baseline gap-2.5 font-display text-[3.4rem] font-black leading-none tracking-tight tabular-nums sm:text-[3.75rem]">
                  +{receipt.credits.toLocaleString("en-US")}
                  <span className="text-xl font-bold opacity-90">tokens</span>
                </p>
                {receipt.bonus > 0 && <p className="relative mt-2 text-[13.5px] font-semibold opacity-90">✦ Includes {receipt.bonus} bonus tokens</p>}
              </>
            )}
          </div>

          <div aria-hidden="true" className="relative h-[22px] bg-neutral-950">
            <span className="absolute -left-[11px] top-0 h-[22px] w-[22px] rounded-full bg-neutral-900" />
            <span className="absolute -right-[11px] top-0 h-[22px] w-[22px] rounded-full bg-neutral-900" />
            <span className="absolute left-[18px] right-[18px] top-[10px] border-t-2 border-dashed border-neutral-700" />
          </div>

          <dl className="bg-neutral-950 px-[1.375rem] pb-4 pt-0.5 text-[13.5px]">
            {pro && (
              <Row label="Tokens added">
                <span className="inline-flex items-center gap-1.5">
                  <TokenIcon className="h-3.5 w-3.5" /> +{receipt.credits}
                  {receipt.bonus > 0 && <span className="font-normal text-neutral-400">· {receipt.bonus} bonus</span>}
                </span>
              </Row>
            )}
            <Row label="Paid">{paid}</Row>
            {pro ? (
              <Row label="Renews">{telegram ? <>Automatically <span className="font-normal text-neutral-400">· cancel in Telegram</span></> : <>By you <span className="font-normal text-neutral-400">· we remind you first</span></>}</Row>
            ) : (
              <Row label="Order">{orderCode(receipt.id)} <span className="font-normal text-neutral-400">· {date(receipt.paidAt)}</span></Row>
            )}
            {balance !== null && (
              <div className="mt-1 flex items-center justify-between gap-3 border-t border-neutral-800 pt-3">
                <dt className="font-semibold text-neutral-100">Balance now</dt>
                <dd className="flex items-center gap-[7px] font-display text-[22px] font-extrabold tabular-nums text-neutral-50">
                  <TokenIcon className="h-5 w-5" /> {balance.toLocaleString("en-US")}
                </dd>
              </div>
            )}
          </dl>
        </div>

        <div className="mt-[1.125rem] flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex h-12 items-center justify-center rounded-full border border-neutral-700 bg-neutral-950 px-[1.375rem] text-[15px] font-semibold text-neutral-100 transition-colors hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500"
          >
            Close
          </button>
          <Link
            href="/inject"
            onClick={onClose}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-brand-400 to-brand-600 text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgb(232_38_94/0.85),inset_0_1px_0_rgb(255_255_255/0.25)] transition-all hover:from-brand-300 hover:to-brand-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
          >
            <Sparkles /> Start creating
          </Link>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="text-neutral-400">{label}</dt>
      <dd className="text-right font-semibold text-neutral-100">{children}</dd>
    </div>
  );
}

function Sparkles() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[17px] w-[17px] fill-white">
      <path d="M12 2c.8 5 3.4 7.6 8.4 8.4-5 .8-7.6 3.4-8.4 8.4-.8-5-3.4-7.6-8.4-8.4C8.6 9.6 11.2 7 12 2Z" />
      <path d="M19 15c.3 1.9 1.3 2.9 3.2 3.2-1.9.3-2.9 1.3-3.2 3.2-.3-1.9-1.3-2.9-3.2-3.2 1.9-.3 2.9-1.3 3.2-3.2Z" opacity=".8" />
    </svg>
  );
}
