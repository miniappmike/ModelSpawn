"use client";

/**
 * Tells the Payment confirmed pop-up to look for a new payment. `watchPayments` is for a payment that finishes somewhere
 * else (a Telegram or crypto tab): for the next 30 minutes the pop-up asks every few seconds while this page is on
 * screen, and when the person comes back to it. `checkPaymentsNow` is for one that just finished here (Base Pay).
 */
export const PAYMENT_CHECK_EVENT = "ms:payment-check";
export const WATCH_KEY = "ms.paymentWatchUntil";
export const WATCH_MS = 30 * 60_000;

export function watchPayments(): void {
  try {
    localStorage.setItem(WATCH_KEY, String(Date.now() + WATCH_MS));
  } catch {
    // Private window: this page still checks while it stays open.
  }
  window.dispatchEvent(new CustomEvent(PAYMENT_CHECK_EVENT, { detail: { watch: true } }));
}

export function checkPaymentsNow(): void {
  window.dispatchEvent(new CustomEvent(PAYMENT_CHECK_EVENT));
}

export function watching(): boolean {
  try {
    return Number(localStorage.getItem(WATCH_KEY)) > Date.now();
  } catch {
    return false;
  }
}

export function stopWatching(): void {
  try {
    localStorage.removeItem(WATCH_KEY);
  } catch {
    // Nothing to clear.
  }
}
