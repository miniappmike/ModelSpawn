import Link from "next/link";
import { PRODUCT_COLOR, PRODUCTS, REVENUE_RANGES, STAR_PAYOUT_USD, type Revenue } from "@/lib/admin-revenue";
import { RevenueChart } from "@/components/admin-revenue-chart";
import { cn } from "@/lib/utils";

const SHORT: Record<string, string> = { "7d": "7D", "14d": "14D", "30d": "30D", "6m": "6M", all: "All" };
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Admin → Orders: verified payments received over a chosen range, split by product, with a line for each product
 * over time. Hovering (or tapping) a day, week or month shows what sold and how it was paid. */
export function AdminRevenue({ r }: { r: Revenue }) {
  const per = r.unit === "day" ? "day" : r.unit === "week" ? "week" : "month";
  return (
    <section className="panel flex flex-col gap-4 p-4 sm:gap-5 sm:p-5" aria-labelledby="revenue-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="revenue-title" className="text-sm font-medium text-neutral-400">Verified payments received</h2>
          <p className="mt-1 font-display text-3xl font-bold sm:text-4xl tabular-nums text-neutral-50">{money(r.total)}</p>
          <p className="mt-1 text-xs text-neutral-400 sm:text-sm">
            {r.orders} paid {r.orders === 1 ? "order" : "orders"}
          </p>
        </div>
        <nav aria-label="Range" className="grid w-full grid-cols-5 gap-1 rounded-xl border border-neutral-800 bg-neutral-950/60 p-1 sm:flex sm:w-auto">
          {REVENUE_RANGES.map((x) => (
            <Link
              key={x.id}
              href={`/admin?tab=orders&range=${x.id}`}
              scroll={false}
              aria-current={x.id === r.range ? "page" : undefined}
              className={cn("rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition-colors sm:px-3", x.id === r.range ? "bg-neutral-100 text-neutral-950" : "text-neutral-400 hover:text-neutral-100")}
            >
              <span className="sm:hidden">{SHORT[x.id] ?? x.label}</span>
              <span className="hidden sm:inline">{x.label}</span>
            </Link>
          ))}
        </nav>
      </div>

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4">
        {PRODUCTS.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 sm:flex-col sm:items-start sm:gap-1">
            <span className="flex items-center gap-2 text-sm text-neutral-300">
              <span className="block h-1 w-4 shrink-0 rounded-full" style={{ background: PRODUCT_COLOR[p.id] }} />
              {p.label}
            </span>
            <span className="font-display text-lg font-semibold tabular-nums text-neutral-50 sm:text-xl">
              {money(r.products[p.id])}{" "}
              <span className="font-sans text-xs font-medium text-neutral-400 sm:text-sm">{r.total > 0 ? Math.round((r.products[p.id] / r.total) * 100) : 0}%</span>
            </span>
          </li>
        ))}
      </ul>

      <RevenueChart buckets={r.buckets} unit={r.unit} />

      <div className="flex flex-col gap-1 text-[11px] leading-snug text-neutral-500 sm:text-xs">
        <p className="flex items-center gap-2">
          <svg width="18" height="4" aria-hidden="true" className="shrink-0">
            <line x1="0" y1="2" x2="18" y2="2" stroke="#fafafc" strokeWidth="2" strokeDasharray="5 4" />
          </svg>
          <span>
            All revenue. One band a {per}: <span className="hidden sm:inline">hover one</span>
            <span className="sm:hidden">tap or drag along the bands</span> to see what sold and how it was paid.
          </span>
        </p>
        <p>
          Crypto and Base (USDC) count at their dollar price; Telegram at about ${STAR_PAYOUT_USD} per Star, what Telegram pays out.
          {r.manual > 0 && <> Orders marked paid by hand ({money(r.manual)}) aren&apos;t included.</>}
        </p>
      </div>
    </section>
  );
}
