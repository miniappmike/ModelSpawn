import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/env";
import { PRO } from "@/lib/plans";
import { CONTACT_EMAIL } from "@/lib/links";
import { fulfillOrder, getOrder, renewProOrder, type OrderKind, type StoredOrder } from "@/lib/orders";
import { fulfilPersonaOrder, personaPrecheckProblem } from "@/lib/marketplace/persona-orders";
import { alertPaid, connectAlertChat } from "@/lib/payments/alerts";
import { BOT_COMMANDS, commandReply, commandWord, NOT_A_COMMAND, type Reply } from "@/lib/telegram-commands";

/**
 * Telegram Stars payments through the ModelSpawn bot.
 *
 * Checkout: the site makes an invoice link for the order (Pro as a 30-day Stars subscription, packs as one payment) and
 * sends the buyer to it; Telegram opens the payment, where they can buy Stars with a card, Apple Pay or Google Pay.
 * Telegram then sends the bot's updates to /api/webhooks/telegram: a pre-checkout check (answered here), then the
 * successful payment, which delivers the order once. Each Pro renewal arrives as another successful payment.
 */

export const telegramEnabled = () => !!env.TELEGRAM_BOT_TOKEN;

/** Telegram's subscription period: exactly 30 days, the only one it allows. */
export const SUBSCRIPTION_SECONDS = 2_592_000;

/** The secret Telegram sends with every update (set with setWebhook), so nobody else can post to the webhook. */
export function telegramWebhookSecret(): string {
  return createHmac("sha256", env.WEBHOOK_SECRET).update(`telegram:${env.TELEGRAM_BOT_TOKEN ?? ""}`).digest("hex").slice(0, 64);
}

export class TelegramError extends Error {}

export async function telegramApi<T = unknown>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new TelegramError("Telegram payments aren't set up yet.");
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!json?.ok) throw new TelegramError(json?.description ?? `Telegram ${method} failed (${res.status})`);
  return json.result as T;
}

/** A link that opens the Stars payment for this order. Pro is a subscription that renews every 30 days. */
export async function createStarsInvoiceLink(order: { orderId: string; kind: OrderKind; amountStars: number; label: string }): Promise<string> {
  const pro = order.kind === "pro";
  return telegramApi<string>("createInvoiceLink", {
    title: pro ? "ModelSpawn Pro" : order.kind === "persona" ? "ModelSpawn persona" : "ModelSpawn tokens",
    description: pro
      ? `${order.label}. Your own API keys, no daily limits on prompts or images. Renews every 30 days until you cancel in Telegram.`
      : order.kind === "persona"
        ? `${order.label}. Her full-size sheets, reference photos and profile go to your account, and she's never sold again.`
        : `${order.label}, added to your account straight away. Bought tokens never expire.`,
    payload: order.orderId,
    currency: "XTR",
    prices: [{ label: order.label, amount: order.amountStars }],
    ...(pro ? { subscription_period: SUBSCRIPTION_SECONDS } : {}),
  });
}

// The parts of a Telegram update this bot reads.
interface Update {
  update_id: number;
  pre_checkout_query?: { id: string; currency: string; total_amount: number; invoice_payload: string };
  message?: {
    chat: { id: number; type?: string };
    from?: { id: number };
    text?: string;
    successful_payment?: {
      currency: string;
      total_amount: number;
      invoice_payload: string;
      telegram_payment_charge_id: string;
      is_recurring?: boolean;
      is_first_recurring?: boolean;
    };
  };
}

const SITE = () => env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

const say = (chatId: number, text: string) => telegramApi("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true } }).catch(() => null);

/** A command's answer with its link buttons. If Telegram refuses the buttons (it only takes https links), the text still goes. */
async function sayReply(chatId: number, reply: Reply): Promise<void> {
  if (reply.buttons?.length) {
    const sent = await telegramApi("sendMessage", {
      chat_id: chatId,
      text: reply.text,
      link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: reply.buttons.map((b) => [{ text: b.text, url: b.url }]) },
    }).catch(() => null);
    if (sent) return;
  }
  await say(chatId, reply.text);
}

/** Why an order can't be paid with this pre-checkout, or null when it can. */
export function precheckProblem(order: StoredOrder | null, q: { currency: string; total_amount: number }): string | null {
  if (!order) return "This order wasn't found. Start again from the ModelSpawn site.";
  if (order.provider !== "telegram") return "This order isn't a Telegram payment. Start again from the ModelSpawn site.";
  if (order.status === "cancelled" || order.status === "failed") return "This order was cancelled. Start again from the ModelSpawn site.";
  if (order.status === "paid" && order.kind !== "pro") return "This order is already paid.";
  if (q.currency !== "XTR" || q.total_amount !== order.amount_stars) return "The price changed. Start again from the ModelSpawn site.";
  return null;
}

/** Handles one update from Telegram. Never throws for a bad update (Telegram would just send it again). */
export async function handleTelegramUpdate(update: Update): Promise<void> {
  const q = update.pre_checkout_query;
  if (q) {
    // Telegram waits at most 10 seconds for this answer.
    const order = await getOrder(q.invoice_payload);
    // A persona must still be the buyer's to have: refusing here means Telegram takes no payment.
    const problem = precheckProblem(order, q) ?? (order?.kind === "persona" ? await personaPrecheckProblem(order) : null);
    await telegramApi("answerPreCheckoutQuery", problem ? { pre_checkout_query_id: q.id, ok: false, error_message: problem } : { pre_checkout_query_id: q.id, ok: true });
    return;
  }

  const msg = update.message;
  const paid = msg?.successful_payment;
  if (msg && paid) {
    const order = await getOrder(paid.invoice_payload);
    if (!order || paid.currency !== "XTR" || paid.total_amount !== order.amount_stars) {
      console.error("[telegram] payment that doesn't match an order", paid.invoice_payload, paid.total_amount);
      await say(msg.chat.id, `Thanks, your payment was received, but we couldn't match it to an order. Email ${CONTACT_EMAIL} with this code: ${paid.telegram_payment_charge_id}`);
      return;
    }
    if (order.kind === "persona") return void (await deliverPersona(order, msg.chat.id, msg.from?.id ?? msg.chat.id, paid.telegram_payment_charge_id));
    // A renewal of a Pro subscription (the first payment is handled like any order).
    const renewal = order.status === "paid" && order.kind === "pro" && paid.is_recurring && !paid.is_first_recurring;
    const delivered = renewal ? await renewProOrder(order, "telegram", paid.telegram_payment_charge_id) : await fulfillOrder(order.id, "telegram", paid.telegram_payment_charge_id);
    if (delivered) {
      await alertPaid(order, "telegram", renewal);
      await say(
        msg.chat.id,
        order.kind === "pro"
          ? `${renewal ? "Renewed" : "Done"}! Your ModelSpawn Pro is active for ${PRO.days} days, with ${renewal ? PRO.monthlyCredits : order.credits} tokens. It renews every 30 days until you cancel it in Telegram.\n\n${SITE()}/characters`
          : `Done! ${order.credits.toLocaleString("en-US")} tokens were added to your ModelSpawn account.\n\n${SITE()}/tokens`,
      );
    }
    return;
  }

  // Commands (see `telegram-commands.ts`). Telegram asks bots that take payments to offer terms and support.
  if (!msg?.text) return;
  const words = msg.text.trim().split(/\s+/);
  const command = commandWord(msg.text);
  // An admin connecting alerts: "/start alerts_<code>" from the link in Admin.
  if (command === "/start" && words[1]?.startsWith("alerts_")) return void (await say(msg.chat.id, await connectAlertChat(words[1].slice(7), msg.chat.id)));
  const reply = commandReply(command, SITE());
  if (reply) return void (await sayReply(msg.chat.id, reply));
  // Plain chatter in a group is none of the bot's business; in a private chat, point to /help.
  if (command.startsWith("/") || !msg.chat.type || msg.chat.type === "private") await sayReply(msg.chat.id, NOT_A_COMMAND);
}

/**
 * A paid persona: sells her to the buyer (once) and links them to her. If she wasn't theirs to have after all (bought
 * by someone else between the check and the payment), the Stars go straight back.
 */
async function deliverPersona(order: StoredOrder, chatId: number, payerId: number, chargeId: string): Promise<void> {
  const d = await fulfilPersonaOrder(order, "telegram", chargeId);
  if (d.refund) {
    const refunded = await telegramApi("refundStarPayment", { user_id: payerId, telegram_payment_charge_id: chargeId }).then(() => true, () => false);
    console.error(`[telegram] persona order ${order.id} not delivered (${d.outcome}); refund ${refunded ? "sent" : "FAILED"}`);
    await say(
      chatId,
      refunded
        ? "Sorry, she was bought by someone else just before your payment went through. Your Stars have been refunded."
        : `Sorry, she was bought by someone else just before your payment went through. Email ${CONTACT_EMAIL} with this code for a refund: ${chargeId}`,
    );
    return;
  }
  if (!d.firstTime) return;
  await alertPaid(order, "telegram");
  await say(chatId, `Done! She's yours. Her full-size sheets, reference photos and profile are in your account now.\n\n${SITE()}/characters${d.characterId ? `/${d.characterId}` : ""}`);
}

/** Points Telegram at this site's webhook and sets the bot's commands. Run once from Admin after adding the token. */
export async function connectTelegramBot(): Promise<{ username: string; url: string }> {
  const url = `${SITE()}/api/webhooks/telegram`;
  await telegramApi("setWebhook", {
    url,
    secret_token: telegramWebhookSecret(),
    allowed_updates: ["message", "pre_checkout_query"],
    drop_pending_updates: false,
  });
  await telegramApi("setMyCommands", { commands: BOT_COMMANDS });
  const me = await telegramApi<{ username: string }>("getMe");
  return { username: me.username, url };
}

/** The bot's name and whether its webhook points here, for Admin. */
export async function telegramStatus(): Promise<{ username: string; connected: boolean; lastError: string | null }> {
  const [me, hook] = await Promise.all([
    telegramApi<{ username: string }>("getMe"),
    telegramApi<{ url: string; last_error_message?: string }>("getWebhookInfo"),
  ]);
  return { username: me.username, connected: hook.url === `${SITE()}/api/webhooks/telegram`, lastError: hook.last_error_message ?? null };
}
