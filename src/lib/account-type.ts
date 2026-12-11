/**
 * Account types, set by an admin in Admin → People. Separate from the plan (Free / Pro): a beta tester can be on
 * either. Beta testers have no character limit; everything else follows their plan. Stored in
 * `profiles.account_type` (migration 0041), which only the service role can change.
 */
export const ACCOUNT_TYPES = ["standard", "beta_tester"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = { standard: "Standard", beta_tester: "Beta Tester" };

/** Anything unknown (or the column missing before migration 0041) reads as standard, so it never grants extra access. */
export const parseAccountType = (v: unknown): AccountType => (v === "beta_tester" ? "beta_tester" : "standard");
export const isAccountType = (v: unknown): v is AccountType => typeof v === "string" && (ACCOUNT_TYPES as readonly string[]).includes(v);
