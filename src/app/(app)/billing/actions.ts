"use server";

import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { createOrder, getOrder, releasePersonaHold, type CreatedOrder, type OrderInput } from "@/lib/orders";
import { enforceRateLimit } from "@/lib/ratelimit";
import { RateLimitError, UserFacingError } from "@/lib/errors";
import { createStarsInvoiceLink, telegramEnabled } from "@/lib/payments/telegram";
import { createCryptoInvoice, nowpaymentsEnabled } from "@/lib/payments/nowpayments";
import { basePayEnabled } from "@/lib/payments/base-config";
import { confirmBasePayment, reportStrayBasePayment, validPaymentId, type BaseConfirm } from "@/lib/payments/basepay";
import type { PayMethod } from "@/lib/payments/methods";

export type CheckoutResult = { ok: true; order: CreatedOrder } | { ok: false; error: string };

/**
 * Starts buying Pro or a token pack: records the order, then makes the payment page for the chosen method (Telegram
 * Stars, or crypto through NOWPayments) and returns its link. The page sends the buyer there. For Base Pay there is
 * no link: the buyer pays in Base's popup and the page then calls confirmBasePay with the payment's id.
 */
export async function startCheckout(input: OrderInput, deviceId?: string, method: PayMethod = "telegram"): Promise<CheckoutResult> {
  try {
    const { user } = await requireUser();
    await enforceRateLimit(user.id, "checkout", 10, 60);
    if (method === "telegram" && !telegramEnabled()) throw new UserFacingError("Paying with Telegram isn't available yet.");
    if (method === "crypto" && !nowpaymentsEnabled()) throw new UserFacingError("Paying with crypto isn't available yet.");
    if (method === "base" && !basePayEnabled()) throw new UserFacingError("Paying with Base isn't available yet.");
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const device = typeof deviceId === "string" && /^[\w-]{8,64}$/.test(deviceId) ? deviceId : null;
    const kind: OrderInput =
      input?.kind === "pro"
        ? { kind: "pro" }
        : input?.kind === "persona"
          ? { kind: "persona", listingId: String((input as { listingId?: unknown }).listingId ?? "") }
          : { kind: "pack", packId: String((input as { packId?: unknown })?.packId ?? "") };
    const order = await createOrder(user, kind, { deviceId: device, ip }, method === "telegram" ? "telegram" : method === "base" ? "base" : "nowpayments");
    if (method === "base") return { ok: true, order };
    try {
      order.checkoutUrl = method === "telegram" ? await createStarsInvoiceLink(order) : await createCryptoInvoice(order);
    } catch (e) {
      console.error(`[checkout] ${method} payment page failed`, e instanceof Error ? e.message : e);
      throw new UserFacingError(`Couldn't open the ${method === "telegram" ? "Telegram" : "crypto"} payment. Try again in a moment.`);
    }
    return { ok: true, order };
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: `Too many tries. Try again in ${e.retryAfterSeconds}s.` };
    if (e instanceof UserFacingError) return { ok: false, error: e.message };
    console.error("checkout failed", e);
    return { ok: false, error: "Couldn't start checkout. Try again." };
  }
}

/** Gives up the buyer's 15-minute hold on a persona (they closed checkout without paying). */
export async function releaseCheckoutHold(listingId: string): Promise<void> {
  try {
    const { user } = await requireUser();
    if (/^[0-9a-f-]{36}$/i.test(listingId)) await releasePersonaHold(listingId, user.id);
  } catch {
    // The hold simply runs out after 15 minutes.
  }
}

export type BaseConfirmResult = BaseConfirm | { state: "failed"; message: string };

/**
 * After the buyer paid in Base's popup: checks the payment on Base (amount and receiving wallet) and delivers the order
 * once it has settled. "pending" means ask again in a few seconds.
 */
export async function confirmBasePay(orderId: string, paymentId: string): Promise<BaseConfirmResult> {
  try {
    const { user } = await requireUser();
    await enforceRateLimit(user.id, "base-confirm", 60, 60);
    if (!validPaymentId(paymentId) || !/^[0-9a-f-]{36}$/i.test(orderId)) return { state: "failed", message: "That payment couldn't be checked." };
    const order = await getOrder(orderId);
    if (!order || order.user_id !== user.id) return { state: "failed", message: "That order wasn't found." };
    return await confirmBasePayment(order, paymentId);
  } catch (e) {
    if (e instanceof RateLimitError) return { state: "pending" };
    console.error("[basepay] confirm failed", e instanceof Error ? e.message : e);
    return { state: "pending" };
  }
}

/** The buyer paid with Base but checkout had failed (e.g. someone else held her): tells the admins so they refund it. */
export async function reportBasePayWithoutOrder(paymentId: string, what: string): Promise<void> {
  try {
    const { user } = await requireUser();
    await enforceRateLimit(user.id, "base-stray", 5, 60);
    if (validPaymentId(paymentId)) await reportStrayBasePayment(user.id, paymentId, String(what).slice(0, 120));
  } catch {
    // Nothing more the page can do; the payment is still on Base for the admins to find.
  }
}
