import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";
import { bonusOf, mergeActivity, type ActivityItem, type ActivityKind, type Receipt } from "@/lib/receipts";

/** How far back the Payment confirmed pop-up looks: older payments are never announced (only listed in the Ledger). */
export const RECEIPT_WINDOW_MS = 2 * 60 * 60_000;

type OrderRow = {
  id: string;
  kind: "pro" | "pack" | "persona";
  listing_id: string | null;
  credits: number;
  amount_cents: number;
  amount_stars: number | null;
  first_month_bonus: boolean;
  provider: string | null;
  paid_at: string | null;
  renews_order_id: string | null;
};
const ORDER_COLUMNS = "id, kind, listing_id, credits, amount_cents, amount_stars, first_month_bonus, provider, paid_at, renews_order_id";

/**
 * Token packs and Pro the person paid for in the last two hours, newest first. Renewals that Telegram charged by itself
 * are left out: the pop-up is for a purchase they just made.
 */
export async function recentReceipts(supabase: SupabaseClient, userId: string, now = Date.now()): Promise<Receipt[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("user_id", userId)
    .eq("status", "paid")
    .in("kind", ["pro", "pack"])
    .is("renews_order_id", null)
    .gte("paid_at", new Date(now - RECEIPT_WINDOW_MS).toISOString())
    .order("paid_at", { ascending: false })
    .limit(5);
  if (error) throw new Error("Couldn't read your orders");
  return ((data ?? []) as OrderRow[]).map((o) => ({
    id: o.id,
    kind: o.kind as "pro" | "pack",
    credits: o.credits,
    bonus: bonusOf(o.kind, o.credits, o.amount_cents, o.first_month_bonus),
    amountCents: o.amount_cents,
    amountStars: o.amount_stars,
    provider: o.provider,
    paidAt: o.paid_at ?? new Date(now).toISOString(),
  }));
}

/**
 * The Ledger's Activity feed: what the person bought (orders paid), tokens given and spent, and AI calls, newest first.
 * `before` (an ISO time) asks for the next older page. Each source is read only as far as one page needs.
 */
export async function getActivity(
  supabase: SupabaseClient,
  userId: string,
  o: { kind?: ActivityKind; before?: string; limit: number },
): Promise<{ items: ActivityItem[]; hasMore: boolean }> {
  const want = (k: ActivityKind) => !o.kind || o.kind === k;
  const n = o.limit + 1;
  // Paging: only rows older than the cursor. (Typed loosely: Supabase's builder types are too deep to pass generically.)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const older = (q: any, col: string): PromiseLike<{ data: unknown[] | null; error: unknown }> => (o.before ? q.lt(col, o.before) : q);

  const purchases = async (): Promise<ActivityItem[]> => {
    const { data, error } = await older(
      supabase.from("orders").select(ORDER_COLUMNS).eq("user_id", userId).eq("status", "paid").not("paid_at", "is", null).order("paid_at", { ascending: false }).limit(n),
      "paid_at",
    );
    if (error) return [];
    const rows = (data ?? []) as OrderRow[];
    // A persona's name: her listing is sold, so it is read with the service role, for these orders only.
    const ids = [...new Set(rows.map((r) => r.listing_id).filter((x): x is string => !!x))];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data: ls } = await adminClient().from("marketplace_listings").select("id, name").in("id", ids);
      for (const l of (ls ?? []) as { id: string; name: string | null }[]) names.set(l.id, l.name ?? "");
    }
    return rows.map((r) => ({
      kind: "purchase" as const,
      id: `o:${r.id}`,
      at: r.paid_at!,
      order: r.kind,
      name: r.listing_id ? names.get(r.listing_id) || null : null,
      credits: r.credits,
      bonus: bonusOf(r.kind, r.credits, r.amount_cents, r.first_month_bonus),
      amountCents: r.amount_cents,
      amountStars: r.amount_stars,
      provider: r.provider,
      renewal: !!r.renews_order_id,
    }));
  };

  const tokens = async (): Promise<ActivityItem[]> => {
    const [lots, spends] = await Promise.all([
      // Tokens that came with an order are shown on the purchase itself.
      older(supabase.from("credit_lots").select("id, source, amount, note, created_at").eq("user_id", userId).is("order_id", null).order("created_at", { ascending: false }).limit(n), "created_at"),
      older(supabase.from("credit_spends").select("id, amount, reason, refunded_at, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(n), "created_at"),
    ]);
    const given = ((lots.error ? [] : lots.data) ?? []) as { id: string; source: string; amount: number; note: string | null; created_at: string }[];
    const spent = ((spends.error ? [] : spends.data) ?? []) as { id: string; amount: number; reason: string; refunded_at: string | null; created_at: string }[];
    return [
      ...given.map((l) => ({ kind: "tokens" as const, id: `l:${l.id}`, at: l.created_at, change: l.amount, reason: `lot:${l.source}${l.note ? `:${l.note}` : ""}`, refunded: false })),
      ...spent.map((s) => ({ kind: "tokens" as const, id: `s:${s.id}`, at: s.created_at, change: -s.amount, reason: s.reason, refunded: !!s.refunded_at })),
    ];
  };

  const calls = async (): Promise<ActivityItem[]> => {
    const { data, error } = await older(
      supabase.from("api_ledger").select("id, created_at, platform, job, feature, model, key_source, status, cost_usd, cost_known").order("created_at", { ascending: false }).limit(n),
      "created_at",
    );
    if (error) return [];
    return ((data ?? []) as { id: number; created_at: string; platform: string; job: string; feature: string; model: string | null; key_source: string; status: string; cost_usd: string | number; cost_known: boolean }[]).map((r) => ({
      kind: "api" as const,
      id: `a:${String(r.id).padStart(12, "0")}`,
      at: r.created_at,
      platform: r.platform,
      job: r.job,
      feature: r.feature,
      model: r.model,
      covered: r.key_source === "server",
      failed: r.status === "failed",
      costUsd: Number(r.cost_usd) || 0,
      costKnown: r.cost_known,
    }));
  };

  const lists = await Promise.all([want("purchase") ? purchases() : [], want("tokens") ? tokens() : [], want("api") ? calls() : []]);
  return mergeActivity(lists, o.limit);
}
