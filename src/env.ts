import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  server: {
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    ENCRYPTION_KEY: z.string().min(1),
    ENCRYPTION_KEY_ID: z.string().default("1"),
    WEBHOOK_SECRET: z.string().min(16),
    // lets Vercel Cron call /api/cron/cleanup; without it that route refuses every request
    CRON_SECRET: z.string().min(16).optional(),
    SPICY_API_KEY: z.string().optional(),
    // The model the platform's key uses for prompt writing, sheets and likeness checks (people without their own key).
    SERVER_VISION_MODEL: z.string().min(1).default("anthropic/claude-sonnet-5.5/chat"),
    UPSTASH_REDIS_REST_URL: z.string().url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
    // Payments. Each option shows on the site only once its keys are set.
    TELEGRAM_BOT_TOKEN: z.string().optional(),
    NOWPAYMENTS_API_KEY: z.string().optional(),
    NOWPAYMENTS_IPN_SECRET: z.string().optional(),
    // "1" sends NOWPayments calls to its sandbox (test payments with no real money).
    NOWPAYMENTS_SANDBOX: z.string().optional(),
    // Verifies the deployment webhook (/api/webhooks/deploy); without it that route refuses every request.
    DEPLOY_WEBHOOK_SECRET: z.string().min(8).optional(),
    // Admin → CRM email. Follow-ups go from this Gmail with a Google app password (Google Account → Security →
    // App passwords). Without the password the CRM shows "Email isn't connected" and can't send.
    GMAIL_USER: z.string().email().default("modelspawn@gmail.com"),
    GMAIL_APP_PASSWORD: z.string().optional(),
    // New Drop blasts go through Resend (resend.com) from a sender on a verified domain, e.g.
    // "ModelSpawn <drops@modelspawn.com>"; replies go to GMAIL_USER. Without these, blasts use the Gmail (about 450 a day).
    RESEND_API_KEY: z.string().optional(),
    EMAIL_BLAST_FROM: z.string().optional(),
  },
  client: {
    NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
    NEXT_PUBLIC_APP_URL: z.string().url(),
    // Base Pay (USDC on Base): the wallet address that receives payments. Base Pay shows on the site once it's set.
    NEXT_PUBLIC_BASE_PAY_ADDRESS: z.string().regex(/^0x[0-9a-fA-F]{40}$/, "a 0x wallet address").optional(),
    // "1" uses Base Sepolia, Base's test network (test USDC, no real money).
    NEXT_PUBLIC_BASE_PAY_TESTNET: z.string().optional(),
  },
  runtimeEnv: {
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,
    ENCRYPTION_KEY_ID: process.env.ENCRYPTION_KEY_ID,
    WEBHOOK_SECRET: process.env.WEBHOOK_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    SPICY_API_KEY: process.env.SPICY_API_KEY,
    SERVER_VISION_MODEL: process.env.SERVER_VISION_MODEL,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    NOWPAYMENTS_API_KEY: process.env.NOWPAYMENTS_API_KEY,
    NOWPAYMENTS_IPN_SECRET: process.env.NOWPAYMENTS_IPN_SECRET,
    NOWPAYMENTS_SANDBOX: process.env.NOWPAYMENTS_SANDBOX,
    DEPLOY_WEBHOOK_SECRET: process.env.DEPLOY_WEBHOOK_SECRET,
    GMAIL_USER: process.env.GMAIL_USER,
    GMAIL_APP_PASSWORD: process.env.GMAIL_APP_PASSWORD,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_BLAST_FROM: process.env.EMAIL_BLAST_FROM,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_BASE_PAY_ADDRESS: process.env.NEXT_PUBLIC_BASE_PAY_ADDRESS,
    NEXT_PUBLIC_BASE_PAY_TESTNET: process.env.NEXT_PUBLIC_BASE_PAY_TESTNET,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
