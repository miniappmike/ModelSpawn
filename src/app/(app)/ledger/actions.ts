"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/ratelimit";
import { RateLimitError } from "@/lib/errors";
import { settlePendingLedger } from "@/lib/ledger-sweep";
import { adminClient } from "@/lib/supabase/admin";
import { getLedgerEntries, getLedgerSummary, rangeStart, spendWindows } from "@/lib/ledger";
import type { LedgerEntry, PlatformSpend } from "@/lib/ledger-types";
import { getActivity } from "@/lib/activity";
import type { ActivityItem } from "@/lib/receipts";

const input = z.object({
  // The browser's own offset, so "today" and "this month" mean the person's today and month.
  tzOffsetMinutes: z.number().int().min(-14 * 60).max(14 * 60),
  platform: z.string().trim().min(1).max(100).optional(),
  job: z.enum(["vision", "llm", "image"]).optional(),
  range: z.enum(["today", "week", "month", "all"]),
  /** Only entries newer than this one: how the page stays live. */
  afterId: z.number().int().positive().optional(),
  /** Only entries older than this one: "Load more". */
  beforeId: z.number().int().positive().optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export interface LedgerPage {
  summary: PlatformSpend[];
  entries: LedgerEntry[];
  hasMore: boolean;
}

/** Totals per platform plus a page of entries, both for the person signed in. Null if it could not be read. */
export async function getLedger(raw: unknown): Promise<LedgerPage | null> {
  try {
    const { supabase } = await requireUser();
    const q = input.parse(raw);
    const now = new Date();
    const windows = spendWindows(now, q.tzOffsetMinutes);
    const [summary, page] = await Promise.all([
      getLedgerSummary(supabase, windows, q.job),
      getLedgerEntries(supabase, {
        platform: q.platform,
        job: q.job,
        since: rangeStart(q.range, now, windows),
        afterId: q.afterId,
        beforeId: q.beforeId,
        limit: q.limit,
      }),
    ]);
    return { summary, ...page };
  } catch (e) {
    console.error("ledger read failed", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * The Ledger's Refresh button: looks up SpicyAPI's final charge for the person's calls still showing an estimate (the
 * page then reloads the list). Once every 15 minutes per person; the nightly cleanup job does it for everyone too.
 */
export async function settleMyLedger(): Promise<{ ok: true; settled: number; held: number } | { ok: false; error: string }> {
  try {
    const { user } = await requireUser();
    await enforceRateLimit(user.id, "ledger-refresh", 1, 15 * 60);
    const r = await settlePendingLedger(adminClient(), { userId: user.id, limit: 60, budgetMs: 8000 });
    return { ok: true, settled: r.settled, held: r.held };
  } catch (e) {
    return { ok: false, error: e instanceof RateLimitError ? `You can refresh again in ${Math.ceil(e.retryAfterSeconds / 60)} min.` : "Couldn't check with SpicyAPI. Try again." };
  }
}

const activityInput = z.object({
  kind: z.enum(["purchase", "tokens", "api"]).optional(),
  /** Only items older than this time: "Load more". */
  before: z.string().datetime({ offset: true }).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

/** A page of the Activity feed (purchases, tokens, AI calls) for the person signed in. Null if it could not be read. */
export async function getActivityPage(raw: unknown): Promise<{ items: ActivityItem[]; hasMore: boolean } | null> {
  try {
    const { supabase, user } = await requireUser();
    const q = activityInput.parse(raw);
    return await getActivity(supabase, user.id, q);
  } catch (e) {
    console.error("activity read failed", e instanceof Error ? e.message : e);
    return null;
  }
}
