"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { entitlements } from "@/lib/entitlements";
import { appConfigSchema, saveAppConfig, type AppConfigInput } from "@/lib/app-config";
import { adminClient } from "@/lib/supabase/admin";
import { deleteAccount } from "@/lib/account-deletion";
import { fulfillOrder, getOrder } from "@/lib/orders";
import { fulfilPersonaOrder } from "@/lib/marketplace/persona-orders";
import { connectTelegramBot, telegramEnabled, telegramStatus } from "@/lib/payments/telegram";
import { nowpaymentsEnabled, nowpaymentsStatus } from "@/lib/payments/nowpayments";
import { alertAdmins, alertConnectLink, alertStatus, disconnectAlerts } from "@/lib/payments/alerts";
import { settlePendingLedger, type SweepResult } from "@/lib/ledger-sweep";
import type { AdminPlan } from "@/lib/admin-stats";
import { checkImageModel } from "@/lib/ai/model-check";
import { env } from "@/env";

type Result = { ok: true } | { ok: false; error: string };

async function requireAdmin() {
  const { user } = await requireUser();
  if ((await entitlements.planOf(user.id)) !== "admin") throw new Error("Admins only.");
  return user;
}

/** Checks that the platform's key can use an image model before it is offered to people on tokens (nothing is made). */
export async function checkPlatformImageModel(model: string): Promise<{ ok: true; note?: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const id = model.trim();
    if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*){1,3}$/i.test(id)) return { ok: false, error: "That doesn't look like a model ID. It looks like bytedance/seedream-5.5/edit." };
    if (!env.SPICY_API_KEY) return { ok: false, error: "SPICY_API_KEY isn't set, so there's no key to check with." };
    return await checkImageModel(env.SPICY_API_KEY, id);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't check that model." };
  }
}

/** Saves daily caps and the platform key's model and price. Takes effect within about 15 seconds. */
export async function saveSettings(input: AppConfigInput): Promise<Result> {
  try {
    const user = await requireAdmin();
    const parsed = appConfigSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the numbers: caps are whole numbers from 0, prices are dollars per million tokens." };
    await saveAppConfig(parsed.data, user.id);
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save." };
  }
}

/** Moves someone between Free, Pro and Beta Tester (unlimited characters, otherwise Free). */
export async function setUserPlan(input: { userId: string; plan: AdminPlan }): Promise<Result> {
  try {
    await requireAdmin();
    if (!/^[0-9a-f-]{36}$/i.test(input.userId) || !["free", "pro", "beta"].includes(input.plan)) return { ok: false, error: "That user couldn't be changed." };
    const { error } = await adminClient().from("profiles").update({ plan: input.plan }).eq("id", input.userId);
    if (error) return { ok: false, error: /plan_check/.test(error.message) ? "Run migration 0042 in Supabase first." : "Couldn't change the plan. Try again." };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't change the plan." };
  }
}

/**
 * Marks an order paid and delivers it, exactly as the payment webhook will once checkout is connected. For testing the
 * whole flow until then. Safe to press twice: a paid order is never delivered again.
 */
export async function markOrderPaid(orderId: string): Promise<Result> {
  try {
    await requireAdmin();
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { ok: false, error: "That order couldn't be found." };
    const order = await getOrder(orderId);
    if (order?.kind === "persona") {
      // Sold exactly as a real payment would sell her (purchase_persona); never through fulfill_order.
      const d = await fulfilPersonaOrder(order, "admin", `manual-${order.id}`);
      revalidatePath("/admin");
      if (d.refund) return { ok: false, error: `She couldn't be sold to this buyer (${d.outcome.replace(/_/g, " ")}).` };
      return d.firstTime ? { ok: true } : { ok: false, error: "That order was already paid." };
    }
    const delivered = await fulfillOrder(orderId, "admin", null);
    revalidatePath("/admin");
    return delivered ? { ok: true } : { ok: false, error: "That order was already paid." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't complete the order." };
  }
}

/** Cancels an unpaid order. */
export async function cancelOrder(orderId: string): Promise<Result> {
  try {
    await requireAdmin();
    const { error } = await adminClient().from("orders").update({ status: "cancelled" }).eq("id", orderId).eq("status", "pending");
    if (error) return { ok: false, error: "Couldn't cancel it." };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't cancel it." };
  }
}

/** Looks up SpicyAPI's final charge for calls still showing an estimate (a button on Admin; also run nightly). */
export async function settleCharges(): Promise<{ ok: true; sweep: SweepResult } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const sweep = await settlePendingLedger(adminClient(), { limit: 150, budgetMs: 8000 });
    revalidatePath("/admin");
    return { ok: true, sweep };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't check with SpicyAPI." };
  }
}

export type PaymentsStatus = {
  /** Your own Telegram alerts. */
  alerts: { connected: boolean; since: string | null };
  telegram: { configured: boolean; username?: string; connected?: boolean; lastError?: string | null; error?: string };
  crypto: { configured: boolean; ok?: boolean; sandbox?: boolean; error?: string };
};

/** Whether each way to pay is set up and working, for Admin → Payments. */
export async function getPaymentsStatus(): Promise<PaymentsStatus> {
  const user = await requireAdmin();
  const alerts = await alertStatus(user.id).catch(() => ({ connected: false, since: null }));
  const telegram: PaymentsStatus["telegram"] = { configured: telegramEnabled() };
  const crypto: PaymentsStatus["crypto"] = { configured: nowpaymentsEnabled() };
  await Promise.all([
    telegram.configured &&
      telegramStatus().then(
        (s) => Object.assign(telegram, s),
        (e) => (telegram.error = e instanceof Error ? e.message : "Couldn't reach Telegram."),
      ),
    crypto.configured &&
      nowpaymentsStatus().then(
        (s) => Object.assign(crypto, s),
        (e) => (crypto.error = e instanceof Error ? e.message : "Couldn't reach NOWPayments."),
      ),
  ]);
  return { alerts, telegram, crypto };
}

/** Points the Telegram bot at this site (its webhook and commands). Safe to press again. */
export async function connectTelegram(): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const r = await connectTelegramBot();
    return { ok: true, username: r.username };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't connect the bot." };
  }
}

/**
 * Adds tokens to someone (including yourself), or removes them. Added tokens never expire; removing takes from the
 * tokens that expire soonest first, and never more than they have. Recorded in their token activity.
 */
export async function adjustTokens(input: { userId: string; delta: number; note?: string }): Promise<{ ok: true; balance: number } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const userId = String(input?.userId ?? "");
    const delta = Math.trunc(Number(input?.delta));
    const note = String(input?.note ?? "").trim().slice(0, 120) || null;
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return { ok: false, error: "That person couldn't be found." };
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1_000_000) return { ok: false, error: "Enter a whole number of tokens (not 0)." };
    const db = adminClient();
    const balance = async () => Number((await db.rpc("credit_balance", { p_user: userId })).data ?? 0);
    if (delta > 0) {
      const { error } = await db.from("credit_lots").insert({ user_id: userId, source: "admin", amount: delta, remaining: delta, note });
      if (error) return { ok: false, error: "Couldn't add the tokens." };
    } else {
      const take = Math.min(-delta, await balance());
      if (take <= 0) return { ok: false, error: "They have no tokens to remove." };
      const { error } = await db.rpc("spend_credits", { p_user: userId, p_amount: take, p_reason: note ? `admin: ${note}` : "admin", p_ref: null });
      if (error) return { ok: false, error: "Couldn't remove the tokens." };
    }
    revalidatePath("/admin");
    return { ok: true, balance: await balance() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't change the tokens." };
  }
}

/**
 * Sets someone's token balance to an exact number (adds or removes the difference, recorded like any admin change).
 * The difference is worked out here from their balance now, so a balance that moved since the page loaded is fine.
 */
export async function setTokenBalance(input: { userId: string; balance: number; note?: string }): Promise<{ ok: true; balance: number; delta: number } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const userId = String(input?.userId ?? "");
    const target = Number(input?.balance);
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return { ok: false, error: "That person couldn't be found." };
    if (!Number.isInteger(target) || target < 0 || target > 1_000_000) return { ok: false, error: "Enter a whole number of tokens from 0." };
    const now = Number((await adminClient().rpc("credit_balance", { p_user: userId })).data ?? 0);
    const delta = target - now;
    if (delta === 0) return { ok: true, balance: now, delta: 0 };
    const r = await adjustTokens({ userId, delta, note: input?.note || `set to ${target}` });
    return r.ok ? { ok: true, balance: r.balance, delta } : r;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't change the tokens." };
  }
}

/**
 * Permanently deletes someone's account (their files, login, characters, history, settings, keys and tokens; orders
 * and sales are kept without them), the same as deleting it themselves in Settings. Their email must be typed to
 * confirm. Admin accounts (including your own) can't be deleted here.
 */
export async function deleteUserAccount(input: { userId: string; confirmEmail: string }): Promise<Result> {
  try {
    const me = await requireAdmin();
    const userId = String(input?.userId ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return { ok: false, error: "That person couldn't be found." };
    if (userId === me.id) return { ok: false, error: "You can't delete your own account here." };
    const db = adminClient();
    const { data: u } = await db.auth.admin.getUserById(userId);
    if (!u?.user) return { ok: false, error: "That person couldn't be found." };
    const email = (u.user.email ?? "").toLowerCase();
    if (String(input?.confirmEmail ?? "").trim().toLowerCase() !== (email || userId.toLowerCase())) return { ok: false, error: "Type their email exactly to confirm." };
    if ((await entitlements.planOf(userId)) === "admin") return { ok: false, error: "Admin accounts can't be deleted. Remove their admin access first." };
    await deleteAccount(db, userId);
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.replace("your", "their") : "Couldn't delete the account." };
  }
}

/** Starts connecting your Telegram for alerts: returns the link that opens the bot (press Start there). */
export async function connectAlerts(): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  try {
    const user = await requireAdmin();
    if (!telegramEnabled()) return { ok: false, error: "Set up the Telegram bot first (add TELEGRAM_BOT_TOKEN in Vercel)." };
    const { username } = await telegramStatus();
    return { ok: true, url: await alertConnectLink(user.id, username) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't start connecting." };
  }
}

/** Sends a test alert to your Telegram. */
export async function testAlert(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const user = await requireAdmin();
    const s = await alertStatus(user.id);
    if (!s.connected) return { ok: false, error: "Connect your Telegram first." };
    await alertAdmins("🔔 Test alert from ModelSpawn. Alerts are working.");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't send it." };
  }
}

/** Turns your Telegram alerts off. */
export async function stopAlerts(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const user = await requireAdmin();
    await disconnectAlerts(user.id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't turn them off." };
  }
}
