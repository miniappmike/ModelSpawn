import { env } from "@/env";

/**
 * Base Pay settings, safe for the browser and the server: the wallet address that receives payments
 * (NEXT_PUBLIC_BASE_PAY_ADDRESS; public anyway once someone pays) and whether it's Base's test network.
 */
export const basePayAddress = (): `0x${string}` | null => (env.NEXT_PUBLIC_BASE_PAY_ADDRESS as `0x${string}` | undefined) ?? null;
export const basePayTestnet = (): boolean => env.NEXT_PUBLIC_BASE_PAY_TESTNET === "1";
export const basePayEnabled = (): boolean => !!basePayAddress();

/** A price in cents as the USDC amount Base Pay takes: "149.00". */
export const usdcAmount = (cents: number): string => (cents / 100).toFixed(2);
