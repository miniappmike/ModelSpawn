# Pricing, tokens and payments (built and live)

Last updated November 2026. The numbers live in `src/lib/plans.ts`; change them there, not here.

ModelSpawn sells a prompt-optimization workflow. People pay with **tokens** (the site's credits) or, on Pro, bring
their own model keys.

## Plans

| | Free | Pro ($9.99 / 30 days, or 750 Telegram Stars) |
|---|---|---|
| Tokens | 20 once, at sign-up | 270 the first month (once per person), then 250 a month |
| Own API keys (BYOK) | No | Yes: with an own image key, images cost no tokens |
| Daily limits | Yes, set in Admin → Limits (prompts, likeness checks, images) | Fair-use caps on the platform key, set in the same table (default: 200 likeness checks a day, no limit on prompts or images; own key not counted) |
| Platform key | Yes, paid with tokens | Yes, paid with tokens when no own key |

Admins (`profiles.is_admin`) are unlimited. Pro is either set by hand in Admin (`profiles.plan = 'pro'`) or a paid
30-day pass (`profiles.pro_until`).

## Why these numbers (November 2026)

From the first 30 days of real costs: an image costs about $0.037–0.038 on Seedream at any size (at most about
$0.052), a text call about $0.005, and a likeness check about $0.002 (DeepSeek 4.1 flash, used for all checks on the
platform key). That is about $0.02 a token on average. Crypto packs earn $0.043–0.050 a token. Pro in Stars was 500
(about $6.50 paid out), now 750 (about $9.75), so Stars Pro earns close to the $9.99 crypto price. Stars subscriptions
already running keep the price they started at.

## What tokens cost

- A prompt: 1 token (free when using an own vision key on Pro).
- A profile build: 2 tokens.
- An image: 2 tokens at 1k, 3 at 1.5k, 4 at 2k.
- X references: +3 tokens for each X Reference photo sent with an image (`XREF_CREDITS`; SpicyAPI charges about $0.10 per reference image, owner's figure). 3 tokens bring in $0.115–0.15 at pack prices, so each photo is covered at every pack, only just on the $100 pack.
- Free: likeness checks, copying prompts, and the nudity check before Pin It (one small vision call, shown on the
  ledger as "Pin check").

## Token packs (bought tokens never expire)

| Price | Tokens | Telegram Stars | |
|---|---|---|---|
| $10 | 200 | 800 | |
| $25 | 550 | 1,950 | |
| $50 | 1,200 | 3,850 | Most popular |
| $100 | 2,600 | 7,700 | Best value |

## How tokens work (migration 0023)

- Tokens are held in lots (`credit_lots`: source `signup`, `pro`, `topup` or `admin`) and spent soonest-expiring first
  (`spend_credits`). Pro-month tokens expire when the month does; bought and admin-added tokens don't.
- A failed call gives its tokens back (`refund_credits`). The balance can't go negative.
- The first-month bonus (270 instead of 250) is given once per email, device and IP (`bonus_claims`).
- All of this is server-only (service role); the browser can't change a balance or a plan.

## Payments

There is no card processor. Two ways to pay, each shown once its keys are set in Vercel:

- **Telegram Stars** (`src/lib/payments/telegram.ts`): the @ModelSpawnBot bot makes an invoice link; the buyer pays in
  Telegram (card, Apple Pay, Google Pay). Pro is a Stars subscription that renews every 30 days until cancelled in
  Telegram. Telegram pays out about $0.013 a Star (`STAR_PAYOUT_USD`, an estimate used by the admin chart).
- **Crypto through NOWPayments** (`src/lib/payments/nowpayments.ts`): an invoice in US dollars, opened in a new tab;
  the buyer picks the coin. An order is delivered only when the payment is `finished`, the price matches, and at least
  99% of the amount asked actually arrived (`COVERING`, matching "Payment covering" in NOWPayments). Anything short is
  marked `underpaid` and waits in Admin.

Both deliver through `fulfill_order` (idempotent, so a repeated notice never delivers twice). Orders are in the
`orders` table. Unpaid orders are deleted after 3 days and cancelled or failed ones after 24 hours, by the nightly job;
ones a crypto payment is still moving on are kept.

Env vars: `TELEGRAM_BOT_TOKEN`, `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, optional `NOWPAYMENTS_SANDBOX=1`;
Base Pay: `NEXT_PUBLIC_BASE_PAY_ADDRESS` (receiving wallet), optional `NEXT_PUBLIC_BASE_PAY_TESTNET=1`.
After adding the Telegram token, press **Connect Telegram bot** once in Admin → Orders → Payments.

## Marketplace personas

Bought with Telegram Stars or crypto from her page or the dashboard's trending card: one Buy button opens the list of
ways to pay (`payOptions` in `src/components/pay-options.tsx`): USDC on Base (Base Pay, when
`NEXT_PUBLIC_BASE_PAY_ADDRESS` is set), Telegram Stars, other crypto, and a "Pay by card · Soon" row waiting for a card provider. Checkout holds her for the buyer
for 15 minutes (`reserve_persona`) with a countdown. Her Stars price is `personaStars(price)`: enough Stars that
Telegram's payout (about $0.013 a Star) covers the dollar price, rounded up to 50 ($29 is 2,250 Stars). A paid order
sells her through `purchase_persona`; if she was already sold, Stars are refunded automatically and crypto is flagged
to the admins for a refund.

## Refunds (as written in the Terms)

No returns and no refunds: a purchase buys 30 days of access or tokens, and model costs go to the model provider, which
doesn't refund. Failed generations return their tokens automatically. Support: modelspawn@gmail.com.

## Not built

- A card processor.

## Costs to keep in mind

- Vercel Hobby is for non-commercial use; move to Pro (about $20 a month) before relying on sales.
- Supabase free projects pause when idle and have no backups; Pro is about $25 a month.
