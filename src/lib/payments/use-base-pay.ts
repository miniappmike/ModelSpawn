"use client";

import { useCallback, useEffect, useRef } from "react";
import { confirmBasePay, releaseCheckoutHold, reportBasePayWithoutOrder, startCheckout } from "@/app/(app)/billing/actions";
import { deviceId } from "@/lib/device-id";
import type { OrderInput } from "@/lib/orders";
import { basePayAddress, basePayEnabled, basePayTestnet, usdcAmount } from "@/lib/payments/base-config";

export type BasePayOutcome = { ok: true } | { ok: false; error: string };

/**
 * Paying with Base Pay (one-tap USDC on Base), for any order: a persona, a token pack or Pro.
 *
 * The SDK is loaded ahead (`preload`, or on mount with `eager`) so `run` can open Base's popup straight from the tap
 * (browsers block a popup opened after a wait). The order (and a persona's hold) is made alongside the popup. Once
 * paid, the server checks the payment on Base and delivers the order; this asks again every 3 seconds for up to a
 * minute. `onStage` gets short status lines for the button.
 */
export function useBasePay({ eager = false }: { eager?: boolean } = {}) {
  const sdk = useRef<typeof import("@base-org/account") | null>(null);
  const enabled = basePayEnabled();

  const preload = useCallback(() => {
    if (enabled && !sdk.current) import("@base-org/account").then((m) => (sdk.current = m)).catch(() => {});
  }, [enabled]);
  useEffect(() => {
    if (eager) preload();
  }, [eager, preload]);

  const run = useCallback(
    async ({ input, cents, what, onStage }: { input: OrderInput; cents: number; what: string; onStage?: (text: string) => void }): Promise<BasePayOutcome> => {
      const to = basePayAddress();
      if (!to) return { ok: false, error: "Paying with Base isn't available yet." };
      onStage?.("Confirm in the Base popup...");
      const lib = sdk.current ?? (await import("@base-org/account"));
      const paying = lib.pay({ amount: usdcAmount(cents), to, testnet: basePayTestnet(), telemetry: false });
      const ordering = startCheckout(input, deviceId(), "base");
      let paymentId: string;
      try {
        paymentId = (await paying).id;
      } catch {
        const r = await ordering;
        if (r.ok && input.kind === "persona") void releaseCheckoutHold(input.listingId);
        return { ok: false, error: r.ok ? "Payment cancelled. Nothing was charged." : r.error };
      }
      const r = await ordering;
      if (!r.ok) {
        void reportBasePayWithoutOrder(paymentId, what);
        return { ok: false, error: `${r.error} Your payment went through, so the team has been told and will refund it.` };
      }
      onStage?.("Confirming on Base...");
      for (let i = 0; i < 20; i++) {
        const c = await confirmBasePay(r.order.orderId, paymentId);
        if (c.state === "paid") return { ok: true };
        if (c.state === "failed") return { ok: false, error: c.message };
        await new Promise((ok) => setTimeout(ok, 3000));
      }
      return { ok: false, error: "Your payment is still confirming on Base. It's added as soon as it does; if not within a few minutes, contact support." };
    },
    [],
  );

  return { enabled, preload, run };
}
