import type { Metadata } from "next";
import { FreshLinks } from "@/components/marketplace/fresh-links";
import { MarketBrowser } from "@/components/marketplace/market-browser";
import { entitlements } from "@/lib/entitlements";
import { getLikeStates } from "@/lib/marketplace/likes";
import { getListingStats } from "@/lib/marketplace/stats";
import { parseFilter, parseSort, parseView } from "@/lib/marketplace/view";
import { listDraftListings } from "@/lib/marketplace/admin-data";
import { listPublicListings, marketplaceCounts } from "@/lib/marketplace/public-data";
import { createUserClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Marketplace",
  description: "Ready-made AI models for sale on ModelSpawn. Each one is sold once; after that she is yours to create with.",
  alternates: { canonical: "/marketplace" },
};

// Signed-in and signed-out visitors see different things (admin controls, their own hearts), so never cache this page.
export const dynamic = "force-dynamic";

export default async function MarketplacePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const [tab, sort, view] = [one(params.tab), one(params.sort), one(params.view)];
  const supabase = await createUserClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [listings, counts, isAdmin] = await Promise.all([
    listPublicListings(),
    marketplaceCounts(),
    user ? entitlements.planOf(user.id).then((p) => p === "admin") : false,
  ]);
  const ids = listings.map((l) => l.id);
  // Admins also get the Drafts tab (read with the service role, after the admin check).
  const [likes, stats, drafts] = await Promise.all([getLikeStates(ids), getListingStats(ids), isAdmin ? listDraftListings().catch(() => []) : null]);
  return (
    <>
    <FreshLinks />
    <MarketBrowser
      listings={listings}
      counts={counts}
      likes={likes}
      stats={stats}
      isAdmin={isAdmin}
      initialTab={tab === "sold" ? "sold" : tab === "drafts" && isAdmin ? "drafts" : "available"}
      initialSort={parseSort(sort)}
      initialView={parseView(view)}
      initialFilter={parseFilter(params)}
      drafts={drafts}
    />
    </>
  );
}
