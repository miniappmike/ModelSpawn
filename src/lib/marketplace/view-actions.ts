"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { adminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/ratelimit";
import { currentLiker, getLikeStates } from "@/lib/marketplace/likes";
import { getListingStats } from "@/lib/marketplace/stats";

/** Her live numbers for the stat cards and the heart: views, hearts, Virality Rank, and whether this visitor hearted her. */
export interface LiveStats {
  views: number;
  likes: number;
  rank: number | null;
  liked: boolean;
}

async function readLive(listingId: string): Promise<LiveStats | null> {
  const [stats, likes] = await Promise.all([getListingStats([listingId]), getLikeStates([listingId])]);
  const s = stats[listingId];
  const l = likes[listingId];
  if (!s || !l) return null;
  // Both read the same hearts; the heart button's count is the one the visitor just changed, so it wins.
  return { views: s.views, likes: l.likes, rank: s.rank, liked: l.liked };
}

const ipOf = async () => (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

/**
 * Counts one view of a persona's page and returns her fresh numbers. Each person counts at most 5 times per persona
 * (signed in: per account; signed out: per browser), which the database enforces. Signed-out visits are also limited
 * per network address (10 a day per persona), so clearing cookies in a script can't inflate her Virality Rank. Quietly
 * returns null on any problem: a view is never worth an error.
 */
export async function recordView(listingId: string): Promise<LiveStats | null> {
  const id = z.string().uuid().safeParse(listingId);
  if (!id.success) return null;
  try {
    const viewer = (await currentLiker({ create: true }))!;
    await enforceRateLimit(viewer, "view", 60, 60);
    if (viewer.startsWith("v:")) await enforceRateLimit(`ip:${await ipOf()}`, `view-ip:${id.data}`, 10, 86_400);
    await adminClient().rpc("record_listing_view", { p_listing: id.data, p_viewer: viewer });
  } catch {
    // Rate limited, offline, or before migration 0018: skip counting, still send her numbers.
  }
  try {
    return await readLive(id.data);
  } catch {
    return null;
  }
}

/** Her current numbers, for the page to refresh its stat cards while it's open. Rate limited per network address. */
export async function liveStats(listingId: string): Promise<LiveStats | null> {
  const id = z.string().uuid().safeParse(listingId);
  if (!id.success) return null;
  try {
    await enforceRateLimit(`ip:${await ipOf()}`, "live-stats", 120, 60);
    return await readLive(id.data);
  } catch {
    return null;
  }
}
