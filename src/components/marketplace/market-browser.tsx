"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { linkFailed } from "@/components/marketplace/fresh-links";
import { cn } from "@/lib/utils";
import { LockIcon, SparkIcon } from "@/components/icons";
import { Coverflow, type CoverflowApi } from "@/components/marketplace/coverflow";
import { CARD_VARS, CARD_VARS_SOLO, MarketCard } from "@/components/marketplace/market-card";
import { MarketGrid } from "@/components/marketplace/market-grid";
import { SortControl, TabPills, ViewToggle } from "@/components/marketplace/market-controls";
import { MarketProgress } from "@/components/marketplace/market-progress";
import { FiltersButton, FiltersPanel } from "@/components/marketplace/market-filters";
import { EditPricesButton } from "@/components/marketplace/edit-prices";
import { DraftGrid } from "@/components/marketplace/draft-grid";
import type { DraftCard } from "@/lib/marketplace/admin-data";
import { listingPath } from "@/lib/marketplace/slug";
import { readBrowseSpot, saveBrowseSpot, type BrowseSpot } from "@/lib/marketplace/browse-spot";
import { DEFAULT_SORT, filterCount, marketQuery, matchesFilter, NO_FILTER, sortListings, type ListingStat, type MarketCounts, type MarketFilter, type PublicListing, type SortKey, type ViewMode } from "@/lib/marketplace/view";

type Tab = "available" | "sold" | "drafts";

/**
 * The browse screen: title, live progress, Available/Sold tabs, a row of round "story" bubbles and the coverflow.
 * It takes plain props (the route loads the data), so it renders anywhere.
 */
export function MarketBrowser({
  listings,
  counts,
  likes,
  stats = {},
  isAdmin,
  initialTab = "available",
  initialSort = DEFAULT_SORT,
  initialView = "cards",
  initialFilter = NO_FILTER,
  drafts = null,
}: {
  listings: PublicListing[];
  counts: MarketCounts;
  likes: Record<string, { likes: number; liked: boolean }>;
  /** Views, likes and Virality Rank per persona (used for sorting and the grid badges). */
  stats?: Record<string, ListingStat>;
  isAdmin: boolean;
  initialTab?: Tab;
  initialSort?: SortKey;
  initialView?: ViewMode;
  /** Looks and search from the address (?hair=pink&q=...). */
  initialFilter?: MarketFilter;
  /** Admins only: drafts and live listings with unpublished edits, for the Drafts tab. */
  drafts?: DraftCard[] | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab === "drafts" && !drafts ? "available" : initialTab);
  const [filter, setFilter] = useState<MarketFilter>(initialFilter);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const nFilters = filterCount(filter);
  const [sort, setSort] = useState<SortKey>(initialSort);
  const [view, setView] = useState<ViewMode>(initialView);
  const [active, setActive] = useState(0);
  const api = useRef<CoverflowApi>(null);
  const onTab = useMemo(() => listings.filter((l) => l.state === tab), [listings, tab]);
  // Filters narrow the tab; sorting only changes the order.
  const shown = useMemo(() => sortListings(onTab.filter((l) => matchesFilter(l, filter)), stats, sort), [onTab, stats, sort, filter]);
  const nAvailable = listings.filter((l) => l.state === "available").length;
  const nSold = listings.length - nAvailable;

  // Remember the tab, sort and view in the address, so a refresh or Back from a persona page returns here. No navigation needed.
  function remember(next: { tab: Tab; sort: SortKey; view: ViewMode; filter?: MarketFilter }) {
    try {
      const q = marketQuery({ tab: next.tab === "drafts" ? undefined : next.tab, sort: next.sort, view: next.view, filter: next.filter ?? filter });
      history.replaceState(null, "", `/marketplace${next.tab === "drafts" ? (q ? `${q}&tab=drafts` : "?tab=drafts") : q}`);
    } catch {
      // not important
    }
  }
  function pick(next: Tab) {
    setTab(next);
    setActive(0);
    remember({ tab: next, sort, view });
  }
  function pickSort(next: SortKey) {
    setSort(next);
    setActive(0);
    remember({ tab, sort: next, view });
  }
  function pickFilter(next: MarketFilter) {
    setFilter(next);
    setActive(0);
    // Filters and search only narrow the list; it stays in the sort the shopper picked.
    remember({ tab, sort, view, filter: next });
  }
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  function pickView(next: ViewMode) {
    setView(next);
    remember({ tab, sort, view: next });
  }

  const onActive = useCallback((i: number) => setActive(i), []);

  // Coming back from her page (the back arrow or the browser's Back) returns to the same card and the same place on
  // the page. The spot is saved on every click here, just before a card or link opens her page.
  const list = `${tab}${marketQuery({ sort, view, filter })}`;
  const [returning, setReturning] = useState(false);
  // Read once (reading clears it); kept here so React's development double run of the effect still finds it.
  const arrived = useRef<BrowseSpot | null | undefined>(undefined);
  function rememberSpot() {
    saveBrowseSpot({ list, listingId: view === "cards" ? (shown[active]?.id ?? null) : null, scrollY: Math.round(window.scrollY) });
  }
  useLayoutEffect(() => {
    if (arrived.current === undefined) arrived.current = readBrowseSpot(list);
    const spot = arrived.current;
    if (!spot) return;
    setReturning(true);
    const at = spot.listingId ? shown.findIndex((l) => l.id === spot.listingId) : -1;
    if (at > 0) api.current?.jumpToIndex(at);
    // The router may scroll to the top after this runs, so set the page's place again over the next frames.
    let frames = 0;
    const put = () => {
      if (Math.abs(window.scrollY - spot.scrollY) > 1) window.scrollTo({ top: spot.scrollY, behavior: "instant" });
      if (++frames < 10) requestAnimationFrame(put);
    };
    put();
    // Only on arriving at the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const edge = (i: number) => (dir: -1 | 1) => api.current?.scrollToIndex(i + dir);
  // Persona links remember where you came from, so the back arrow returns to the same tab, sort and view.
  const hrefFor = (l: PublicListing) => `${listingPath(l)}${marketQuery({ tab: tab === "drafts" ? undefined : tab, sort, view, filter }) || ""}`;

  return (
    <div onClickCapture={rememberSpot}>
      {/* Wide screens: tabs, title and controls share one row, with the live count and tagline centred under the title.
          Smaller screens stack the title, that line, then one row of tabs and controls (icons only on phones), so her
          card starts as high as it can. */}
      <header className="grid grid-cols-1 items-center lg:grid-cols-[1fr_auto_1fr] lg:gap-x-6">
        <h1 className="hidden text-center font-poster text-[2.6rem] leading-none tracking-wide text-neutral-50 uppercase sm:block lg:col-start-2 lg:row-start-1">Marketplace</h1>
        <div className="flex flex-col items-center justify-center gap-2 text-center sm:mt-2.5 sm:flex-row sm:gap-3.5 lg:col-span-3 lg:row-start-2 lg:mt-2">
          <MarketProgress initial={counts} avatars={listings.filter((l) => l.state === "available" && (l.avatar || l.images[0])).slice(0, 4).map((l) => l.avatar ?? l.images[0].url)} />
          <p className="hidden text-sm leading-relaxed text-neutral-400 [text-wrap:balance] sm:block sm:text-[15px]">One-of-a-kind fictional personas, each sold to exactly one owner.</p>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-2 sm:mt-4 sm:gap-3 lg:contents">
          <TabPills
            className="lg:col-start-1 lg:row-start-1 lg:justify-self-start"
            tabs={[
              { key: "available", label: "Available", count: nAvailable },
              { key: "sold", label: "Sold", count: nSold },
              ...(drafts ? [{ key: "drafts" as const, label: "Drafts", count: drafts.length, accent: true }] : []),
            ]}
            value={tab}
            onChange={pick}
          />
          {tab !== "drafts" && (
            <div className="ml-auto flex items-center gap-1 sm:gap-3 lg:col-start-3 lg:row-start-1 lg:justify-self-end">
              {isAdmin && <EditPricesButton />}
              <FiltersButton count={nFilters} open={filtersOpen} onClick={() => setFiltersOpen((o) => !o)} controls="market-filters" />
              <SortControl value={sort} onChange={pickSort} />
              <ViewToggle value={view} onChange={pickView} />
            </div>
          )}
        </div>
      </header>
      {tab !== "drafts" && (
        <FiltersPanel id="market-filters" open={filtersOpen} listings={onTab} filter={filter} onChange={pickFilter} onClose={closeFilters} sort={sort} onSort={pickSort} matches={shown.length} />
      )}

      {tab === "drafts" && drafts ? (
        drafts.length ? (
          <div className="mt-6">
            <p className="mb-3 font-mono text-xs tracking-[0.18em] text-neutral-400 uppercase">
              {drafts.length} {drafts.length === 1 ? "draft" : "drafts"} · only you can see these
            </p>
            <DraftGrid drafts={drafts} />
          </div>
        ) : (
          <div className="panel animate-fade-up mx-auto mt-8 max-w-md p-8 text-center">
            <p className="font-display text-lg font-semibold text-neutral-100">No drafts</p>
            <p className="mt-1.5 text-sm text-neutral-400">Press List on marketplace on a character to start one.</p>
          </div>
        )
      ) : shown.length === 0 && nFilters > 0 ? (
        <div className="panel animate-fade-up mx-auto mt-8 max-w-md p-8 text-center">
          <p className="font-display text-lg font-semibold text-neutral-100">No models match these filters</p>
          <p className="mt-1.5 text-sm text-neutral-400">Try fewer looks or a different search.</p>
          <button type="button" onClick={() => pickFilter(NO_FILTER)} className="mt-4 inline-flex h-10 items-center rounded-full border border-neutral-700 px-4 text-sm font-semibold text-neutral-100 hover:border-neutral-500">
            Clear filters
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="panel animate-fade-up mx-auto mt-8 max-w-md p-8 text-center">
          <p className="font-display text-lg font-semibold text-neutral-100">{tab === "available" ? "The shelf is empty right now" : "Nothing sold yet"}</p>
          <p className="mt-1.5 text-sm text-neutral-400">
            {tab === "available" ? "New personas are added from time to time. Check back soon." : "When a persona finds her owner she moves here."}
          </p>
        </div>
      ) : (
        view === "grid" ? (
          <div className="mt-6">
            <p className="mb-3 font-mono text-xs tracking-[0.18em] text-neutral-400 uppercase">
              {nFilters ? `${shown.length} ${shown.length === 1 ? "persona matches" : "personas match"}` : tab === "available" ? `${shown.length} ${shown.length === 1 ? "persona" : "personas"} available` : `${shown.length} sold`}
            </p>
            <MarketGrid key={`${tab}-${sort}`} still={returning} listings={shown} likes={likes} stats={stats} isAdmin={isAdmin} hrefFor={hrefFor} />
          </div>
        ) : (
        <>
          {/* Story bubbles: one round photo per persona. Tap to jump to her card. Hidden while there is only one, so her
              card fills the first screen. */}
          {shown.length > 1 && (
          <ul
            key={`stories-${tab}`}
            aria-label="Jump to a persona"
            className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 sm:mt-5 sm:-mx-6 sm:gap-4 sm:px-6 [&>:first-child]:ml-auto [&>:last-child]:mr-auto"
          >
            {shown.map((l, i) => (
              <li key={l.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => api.current?.scrollToIndex(i)}
                  aria-label={`Show ${l.name}`}
                  aria-current={i === active ? "true" : undefined}
                  className="group flex min-h-11 w-14 flex-col items-center gap-1 rounded-2xl sm:w-[4rem] sm:gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                >
                  <span className={cn("relative rounded-full p-[3px] transition-all duration-300", i === active ? "bg-gradient-to-tr from-brand-500 via-brand-300 to-iris-400 scale-105" : "bg-neutral-700 group-hover:bg-neutral-500")}>
                    <span className="block h-11 w-11 overflow-hidden sm:h-[3.25rem] sm:w-[3.25rem] rounded-full border-2 border-neutral-950 bg-neutral-800">
                      {(l.avatar || l.images[0]) && (
                        // eslint-disable-next-line @next/next/no-img-element -- signed storage link
                        <img src={l.avatar ?? l.images[0].url} alt="" loading="lazy" draggable={false} onError={linkFailed} className={cn("h-full w-full object-cover", l.state === "sold" && "saturate-50")} />
                      )}
                    </span>
                    <span className="absolute -right-0.5 -bottom-0.5 flex h-[1.15rem] w-[1.15rem] items-center justify-center rounded-full border-2 border-neutral-950 bg-neutral-100 text-neutral-900">
                      {l.state === "sold" ? <LockIcon className="h-2.5 w-2.5" /> : <SparkIcon className="h-2.5 w-2.5" />}
                    </span>
                  </span>
                  <span className={cn("w-full truncate text-center text-[11px] font-medium", i === active ? "text-neutral-50" : "text-neutral-400")}>{l.name}</span>
                </button>
              </li>
            ))}
          </ul>
          )}

          <Coverflow
            key={`${tab}-${sort}`}
            api={api}
            onActive={onActive}
            label={tab === "available" ? "Available personas" : "Sold personas"}
            count={shown.length}
            cardVars={shown.length > 1 ? CARD_VARS : CARD_VARS_SOLO}
            render={(i, primary) => (
              <MarketCard still={returning} listing={shown[i]} likes={likes[shown[i].id] ?? { likes: 0, liked: false }} isAdmin={isAdmin} onEdge={edge(i)} index={i} href={hrefFor(shown[i])} primary={primary} />
            )}
          />
        </>
        )
      )}
    </div>
  );
}
