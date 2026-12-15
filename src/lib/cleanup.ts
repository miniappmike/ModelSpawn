import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { thumbPathFor } from "@/lib/thumb-path";

/** Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. Refuses everything when no secret is set. */
export function isAuthorizedCron(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Deletes the files of generations past expires_at and clears their output_path. The rows stay so usage
// history is kept. If deleting files fails nothing is cleared, so the next run tries again.
export async function cleanupExpiredGenerations(
  db: SupabaseClient,
  now: Date = new Date(),
  batchSize = 200,
  maxBatches = 10,
): Promise<{ removed: number }> {
  let removed = 0;
  for (let i = 0; i < maxBatches; i++) {
    const { data, error } = await db
      .from("generations")
      .select("id, output_path")
      .not("output_path", "is", null)
      .lte("expires_at", now.toISOString())
      .limit(batchSize);
    if (error) throw new Error("Could not list expired generations");
    if (!data?.length) break;

    const { error: removeError } = await db.storage.from("generations").remove(data.flatMap((r) => [r.output_path as string, thumbPathFor(r.output_path as string)]));
    if (removeError) throw new Error("Could not delete expired files");
    const { error: clearError } = await db
      .from("generations")
      .update({ output_path: null })
      .in("id", data.map((r) => r.id));
    if (clearError) throw new Error("Could not mark generations as expired");
    removed += data.length;
    if (data.length < batchSize) break;
  }
  return { removed };
}

/** How long an unpaid order is kept before the nightly cleanup deletes it. */
export const PENDING_ORDER_DAYS = 3;

/**
 * Deletes orders still pending after PENDING_ORDER_DAYS: someone pressed a pay button and never finished. Orders a
 * payment provider has started on (confirming, partially paid, underpaid...) are kept for you to review, since money
 * may be on its way. Returns how many were deleted.
 */
export async function cleanupStaleOrders(db: SupabaseClient, now = Date.now()): Promise<number> {
  const before = new Date(now - PENDING_ORDER_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("orders")
    .delete()
    .eq("status", "pending")
    .lt("created_at", before)
    .or("provider_status.is.null,provider_status.eq.waiting,provider_status.eq.expired")
    .select("id");
  if (error) {
    // Before migration 0025 there's no provider_status column: fall back to orders with no payment at all.
    if (/provider_status/.test(error.message)) return 0;
    throw new Error(`stale orders: ${error.message}`);
  }
  return data?.length ?? 0;
}

/** How long a cancelled (or failed) order stays in Admin before it's cleared. */
export const CANCELLED_ORDER_HOURS = 24;

/** Whether Admin should still show this order: cancelled and failed ones drop off after CANCELLED_ORDER_HOURS. */
export const showOrder = (o: { status: string; created_at: string }, now = Date.now()) =>
  !(o.status === "cancelled" || o.status === "failed") || Date.parse(o.created_at) >= now - CANCELLED_ORDER_HOURS * 3_600_000;

/**
 * Deletes cancelled and failed orders older than CANCELLED_ORDER_HOURS. As with unpaid orders, one a crypto payment is
 * still moving on (confirming, partially paid...) is kept for you to review. Returns how many were deleted.
 */
export async function cleanupCancelledOrders(db: SupabaseClient, now = Date.now()): Promise<number> {
  const before = new Date(now - CANCELLED_ORDER_HOURS * 3_600_000).toISOString();
  const { data, error } = await db
    .from("orders")
    .delete()
    .in("status", ["cancelled", "failed"])
    .lt("created_at", before)
    .or("provider_status.is.null,provider_status.in.(waiting,expired,failed,refunded)")
    .select("id");
  if (error) {
    if (/provider_status/.test(error.message)) return 0;
    throw new Error(`cancelled orders: ${error.message}`);
  }
  return data?.length ?? 0;
}
