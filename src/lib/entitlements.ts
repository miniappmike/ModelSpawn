import "server-only";
import { cache } from "react";
import { adminClient } from "./supabase/admin";
import { createEntitlements } from "./entitlements-core";
import type { AllowanceKey } from "./limits";
import { parseAccountType, type AccountType } from "./account-type";

export { isEmailVerified } from "./entitlements-core";

/**
 * The account's plan row. Pro is either set by hand on the admin page (`plan`) or a paid 30-day pass (`pro_until`).
 * Before migrations 0023 / 0041 there is no pro_until / account_type column, so that read falls back to the old columns.
 * `accountType`: Beta Testers have no character limit.
 * Cached for one request, so the layout and the page share one read.
 */
export const loadProfile = cache(async function loadProfile(
  userId: string,
): Promise<{ is_admin: boolean; pro: boolean; manualPro: boolean; proUntil: string | null; accountType: AccountType } | null> {
  const db = adminClient();
  // Columns added by later migrations are dropped from the read until they exist (pro_until: 0023, account_type: 0041).
  let cols = ["plan", "is_admin", "pro_until", "account_type"];
  let { data, error } = await db.from("profiles").select(cols.join(", ")).eq("id", userId).maybeSingle();
  for (let late; error && (late = ["account_type", "pro_until"].find((c) => cols.includes(c) && error!.message.includes(c))); ) {
    cols = cols.filter((c) => c !== late);
    ({ data, error } = await db.from("profiles").select(cols.join(", ")).eq("id", userId).maybeSingle());
  }
  if (!data) return null;
  const row = data as { plan?: string; is_admin?: boolean; pro_until?: string | null; account_type?: string };
  const proUntil = row.pro_until ?? null;
  const manualPro = row.plan === "pro";
  return {
    is_admin: row.is_admin === true,
    manualPro,
    proUntil,
    pro: manualPro || (!!proUntil && new Date(proUntil).getTime() > Date.now()),
    accountType: parseAccountType(row.account_type),
  };
});

// Counters and plans are only writable with the service role, so this is the one place that touches them.
export const entitlements = createEntitlements({
  async getProfile(userId) {
    const p = await loadProfile(userId);
    return p ? { plan: p.pro ? "pro" : "free", is_admin: p.is_admin, account_type: p.accountType } : null;
  },
  async consume(userId, key, limit) {
    const { data, error } = await adminClient().rpc("consume_allowance", { p_user: userId, p_key: key, p_limit: limit });
    if (error) throw new Error("Could not check your plan limits. Try again.");
    return data === true;
  },
  async release(userId, key) {
    await adminClient().rpc("release_allowance", { p_user: userId, p_key: key });
  },
  async getUsage(userId) {
    const { data } = await adminClient().from("usage_counters").select("key, count").eq("user_id", userId);
    const out: Partial<Record<AllowanceKey, number>> = {};
    for (const row of data ?? []) out[row.key as AllowanceKey] = row.count;
    return out;
  },
});
