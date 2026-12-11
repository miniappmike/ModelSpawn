"use client";

import { useEffect, useRef, useState } from "react";
import { Cpu, Eye, ImageIcon, Type } from "lucide-react";
import { getActivityPage } from "@/app/(app)/ledger/actions";
import { Button } from "@/components/ui/button";
import { ProGem } from "@/components/pro-badge";
import { TokenIcon } from "@/components/token-icon";
import { MARK } from "@/lib/brand-mark";
import { formatUsd } from "@/lib/pricing";
import { apiWhat, dollars, methodLabel, orderCode, platformLabel, tokenReason, type ActivityItem, type ActivityKind } from "@/lib/receipts";
import { cn } from "@/lib/utils";

const PAGE = 20;
const FILTERS: { id: ActivityKind | undefined; label: string }[] = [
  { id: undefined, label: "All" },
  { id: "purchase", label: "Purchases" },
  { id: "tokens", label: "Tokens" },
  { id: "api", label: "AI calls" },
];

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}

/**
 * The Ledger's Activity feed: everything that moved money or tokens on the account, newest first, grouped by day.
 * Purchases (token packs, Pro, personas) are the money in, so they get the brand's pink outline; tokens given and spent
 * and AI calls are plain rows.
 */
export function LedgerActivity() {
  const [kind, setKind] = useState<ActivityKind | undefined>();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [moreBusy, setMoreBusy] = useState(false);
  const version = useRef(0);

  useEffect(() => {
    const mine = ++version.current;
    setStatus("loading");
    void getActivityPage({ kind, limit: PAGE }).then((page) => {
      if (mine !== version.current) return;
      if (!page) return setStatus("error");
      setItems(page.items);
      setHasMore(page.hasMore);
      setStatus("ready");
    });
  }, [kind]);

  async function loadMore() {
    const before = items[items.length - 1]?.at;
    if (!before) return;
    setMoreBusy(true);
    const mine = version.current;
    const page = await getActivityPage({ kind, limit: PAGE, before });
    setMoreBusy(false);
    if (!page || mine !== version.current) return;
    setItems((prev) => [...prev, ...page.items.filter((n) => !prev.some((p) => p.id === n.id))]);
    setHasMore(page.hasMore);
  }

  const days: { label: string; items: ActivityItem[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.at);
    if (days[days.length - 1]?.label === label) days[days.length - 1].items.push(it);
    else days.push({ label, items: [it] });
  }

  return (
    <section className="mt-6" aria-labelledby="activity-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="activity-title" className="font-display text-lg font-bold text-neutral-50">Activity</h2>
          <p className="mt-0.5 text-sm text-neutral-400">Purchases, tokens and AI calls, newest first. Purchases are outlined in pink.</p>
        </div>
        <div role="tablist" aria-label="Show" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              role="tab"
              aria-selected={kind === f.id}
              onClick={() => setKind(f.id)}
              className={cn(
                "h-9 rounded-full border px-3.5 text-[13px] font-semibold transition-colors",
                kind === f.id ? "border-brand-400/70 bg-brand-500/15 text-brand-300" : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-600",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {status === "error" && <p role="alert" className="mt-4 text-sm text-red-400">Couldn&apos;t load your activity. Reload the page to try again.</p>}
      {status === "loading" && items.length === 0 && <p className="mt-4 text-sm text-neutral-500">Loading...</p>}
      {status === "ready" && items.length === 0 && (
        <p className="mt-4 rounded-2xl border border-neutral-800 bg-neutral-900/60 px-4 py-5 text-sm text-neutral-400">
          {kind === "purchase" ? "No purchases yet. Token packs and Pro you buy show up here." : "Nothing here yet."}
        </p>
      )}

      <div className={cn("mt-4 flex flex-col gap-5 transition-opacity", status === "loading" && items.length > 0 && "opacity-60")}>
        {days.map((d) => (
          <div key={d.label}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">{d.label}</h3>
            <ul className="flex flex-col gap-2">
              {d.items.map((it) => (
                <li key={it.id}>
                  <Blurb item={it} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {hasMore && (
        <div className="mt-4">
          <Button type="button" variant="secondary" size="sm" disabled={moreBusy} onClick={loadMore}>{moreBusy ? "Loading..." : "Load more"}</Button>
        </div>
      )}
    </section>
  );
}

function Shell({ icon, title, tag, meta, amount }: { icon: React.ReactNode; title: React.ReactNode; tag?: React.ReactNode; meta: React.ReactNode; amount: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3 sm:gap-3.5 sm:px-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14.5px] font-semibold text-neutral-50">
          <span className="min-w-0">{title}</span>
          {tag}
        </p>
        <p className="mt-0.5 truncate text-[12.5px] text-neutral-400">{meta}</p>
      </div>
      <div className="shrink-0 text-right">{amount}</div>
    </div>
  );
}

const PLAIN = "rounded-2xl border border-neutral-800 bg-neutral-900/70";
const TILE = "flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950 text-neutral-300";

function Blurb({ item }: { item: ActivityItem }) {
  if (item.kind === "purchase") {
    const title =
      item.order === "pro" ? (item.renewal ? "Pro renewed · 30 days" : "ModelSpawn Pro · 30 days") : item.order === "pack" ? `Bought ${item.credits.toLocaleString("en-US")} tokens` : `Bought ${item.name || "a persona"}`;
    const paid = item.provider === "telegram" && item.amountStars ? methodLabel("telegram", item.amountStars) : `${dollars(item.amountCents)} · ${methodLabel(item.provider)}`;
    const icon =
      item.order === "pro" ? (
        <ProGem className="h-10 w-10" />
      ) : item.order === "pack" ? (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-400/50 bg-neutral-950 shadow-[0_0_18px_-4px_rgb(249_39_118/0.7)]">
          <TokenIcon className="h-6 w-6 -rotate-12" />
        </span>
      ) : (
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[radial-gradient(120%_120%_at_20%_0%,#ff8fc0,#f92776_60%,#a21541)]">
          <svg viewBox="255 655 1540 760" aria-hidden="true" className="w-6 fill-white">
            <path d={MARK} />
          </svg>
        </span>
      );
    return (
      // The brand's pink outline: a gradient border with a soft glow, so money in stands out from usage.
      <div className="rounded-2xl bg-[linear-gradient(135deg,#ff5fa2,#f92776_45%,rgb(123_123_255/0.65))] p-px shadow-[0_0_26px_-8px_rgb(249_39_118/0.65)]">
        <div className="rounded-[15px] bg-[radial-gradient(120%_140%_at_0%_0%,rgb(249_39_118/0.16),transparent_55%)] bg-neutral-950">
          <Shell
            icon={icon}
            title={title}
            tag={<span className="rounded-full border border-brand-400/50 bg-brand-500/15 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-brand-300">Purchase</span>}
            meta={
              <>
                {paid}<span className="max-sm:hidden"> · {orderCode(item.id.slice(2))}</span> · {time(item.at)}
              </>
            }
            amount={
              item.order === "persona" ? (
                <span className="font-display text-lg font-extrabold text-neutral-50">{dollars(item.amountCents)}</span>
              ) : (
                <>
                  <span className="flex items-center justify-end gap-1.5 font-display text-lg font-extrabold tabular-nums text-[#ff8fc0]">
                    <TokenIcon className="h-4 w-4" />+{item.credits.toLocaleString("en-US")}
                  </span>
                  {item.bonus > 0 && <span className="block text-[11.5px] text-neutral-400">incl. {item.bonus} bonus</span>}
                </>
              )
            }
          />
        </div>
      </div>
    );
  }

  if (item.kind === "tokens") {
    const gain = item.change > 0;
    return (
      <div className={PLAIN}>
        <Shell
          icon={
            <span className={TILE}>
              <TokenIcon className="h-5 w-5" />
            </span>
          }
          title={tokenReason(item.reason)}
          tag={item.refunded ? <span className="rounded-full bg-neutral-800 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-neutral-300">Refunded</span> : undefined}
          meta={<>{gain ? "Tokens added" : "Tokens used"} · {time(item.at)}</>}
          amount={
            <span className={cn("font-display text-base font-bold tabular-nums", gain ? "text-emerald-300" : "text-neutral-200", item.refunded && "text-neutral-500 line-through")}>
              {gain ? "+" : "−"}
              {Math.abs(item.change).toLocaleString("en-US")}
            </span>
          }
        />
      </div>
    );
  }

  const Icon = item.job === "image" ? ImageIcon : item.job === "vision" ? Eye : item.job === "llm" ? Type : Cpu;
  return (
    <div className={PLAIN}>
      <Shell
        icon={
          <span className={TILE}>
            <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
          </span>
        }
        title={apiWhat(item.job, item.feature)}
        tag={
          item.failed ? (
            <span className="rounded-full bg-red-950 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-red-300">Failed</span>
          ) : item.covered ? (
            <span className="rounded-full bg-neutral-800 px-2 py-px text-[10px] font-bold uppercase tracking-wide text-neutral-300">Covered by ModelSpawn</span>
          ) : undefined
        }
        meta={
          <>
            {platformLabel(item.platform)}
            {item.model ? ` · ${item.model}` : ""} · {time(item.at)}
          </>
        }
        amount={
          item.costKnown ? (
            <span className={cn("text-sm font-semibold tabular-nums", item.covered ? "text-neutral-500" : "text-neutral-200")}>{formatUsd(item.costUsd)}</span>
          ) : (
            <span className="text-sm text-amber-400">unpriced</span>
          )
        }
      />
    </div>
  );
}
