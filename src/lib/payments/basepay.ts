import "server-only";
import { getPaymentStatus } from "@base-org/account";
import { fulfillOrder, setOrderStatus, type StoredOrder } from "@/lib/orders";
import { fulfilPersonaOrder } from "@/lib/marketplace/persona-orders";
import { alertAdmins, alertPaid } from "@/lib/payments/alerts";
import { basePayAddress, basePayTestnet, usdcAmount } from "@/lib/payments/base-config";

/**
 * Base Pay: one-tap USDC on Base. The buyer pays in Base's popup straight to our wallet (NEXT_PUBLIC_BASE_PAY_ADDRESS);
 * the browser then sends us the payment's id and we look it up on Base ourselves (getPaymentStatus with the amount and
 * recipient we expect), so a made-up or wrong-amount payment can never deliver anything. Each payment id delivers at
 * most once: purchase_persona and fulfil_order refuse a payment id they have already used.
 */

export type BaseConfirm = { state: "paid" } | { state: "pending" } | { state: "failed"; message: string };

/** A Base Pay payment id: the 0x userOp hash that pay() returns. */
export const validPaymentId = (id: unknown): id is string => typeof id === "string" && /^0x[0-9a-fA-F]{64}$/.test(id);

/** Checks the payment on Base and, once it has settled for this order's price, delivers the order (once). */
export async function confirmBasePayment(order: StoredOrder, paymentId: string): Promise<BaseConfirm> {
  const to = basePayAddress();
  if (!to) return { state: "failed", message: "Paying with Base isn't available yet." };
  if (order.provider !== "base") return { state: "failed", message: "That order isn't a Base payment." };
  if (order.status === "paid") return { state: "paid" };

  let status: Awaited<ReturnType<typeof getPaymentStatus>>;
  try {
    status = await getPaymentStatus({
      id: paymentId,
      testnet: basePayTestnet(),
      telemetry: false,
      expectedPayment: { amount: usdcAmount(order.amount_cents), recipient: to },
    });
  } catch (e) {
    // Thrown when the transfer isn't exactly this order's amount to our wallet, or when Base couldn't be reached.
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[basepay] status check failed", order.id, paymentId, msg);
    if (/match|expected|transfer/i.test(msg)) {
      await setOrderStatus(order.id, "amount_mismatch");
      await alertAdmins(`⚠️ Base Pay payment didn't match its order\nOrder ${order.id}, payment ${paymentId}: ${msg}`);
      return { state: "failed", message: "That payment doesn't match this order. The team has been told and will sort it out." };
    }
    return { state: "pending" };
  }
  if (status.status === "pending" || status.status === "not_found") {
    // Kept on the order, so a payment the page stopped waiting for can be found (Admin → Orders) and delivered by hand.
    await setOrderStatus(order.id, `awaiting:${paymentId}`);
    return { state: "pending" };
  }
  if (status.status === "failed") {
    await setOrderStatus(order.id, "failed", true);
    return { state: "failed", message: "The payment didn't go through on Base, so nothing was charged. Try again." };
  }

  if (order.kind === "persona") {
    const d = await fulfilPersonaOrder(order, "base", paymentId);
    if (d.refund) {
      await alertAdmins(
        `↩️ Persona payment needs a refund (${d.outcome})\nOrder ${order.id}, Base Pay ${paymentId}: $${usdcAmount(order.amount_cents)} USDC from ${status.sender ?? "?"}. Send it back from the receiving wallet.`,
      );
      return { state: "failed", message: "She was bought by someone else just before your payment arrived. Your USDC will be refunded." };
    }
    if (d.firstTime) await alertPaid(order, "crypto");
    return { state: "paid" };
  }
  const delivered = await fulfillOrder(order.id, "base", paymentId);
  if (delivered) await alertPaid(order, "crypto");
  return { state: "paid" };
}

/** A Base payment made while checkout failed (no order to deliver): the admins check it and refund. */
export async function reportStrayBasePayment(userId: string, paymentId: string, what: string): Promise<void> {
  await alertAdmins(`↩️ Base Pay payment without an order (check it; likely a refund)\nUser ${userId}, payment ${paymentId}, for ${what}.`);
}
