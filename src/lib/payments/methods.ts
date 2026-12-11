/**
 * The ways to pay on the site. Telegram: Stars (bought with a card, Apple Pay or Google Pay). Crypto: NOWPayments.
 * Base: Base Pay, one-tap USDC on Base from a Base or Coinbase account.
 */
export type PayMethod = "telegram" | "crypto" | "base";

/** Which ways to pay are set up (their keys are in the environment). */
export interface PayMethods {
  telegram: boolean;
  crypto: boolean;
  base: boolean;
}
