// Who the CRM knows about, who gets a blast (audience filters), and which alert rules match whom. Pure, so it is tested
// directly and the Blasts screen can count matches in the browser as filters change.

import { firstNameFromEmail, type MergeData } from "@/lib/crm/merge";

export type CrmPlan = "free" | "pro" | "beta";

export interface CrmPerson {
  id: string;
  email: string | null;
  plan: CrmPlan;
  isAdmin: boolean;
  createdAt: string;
  lastSignIn: string | null;
  characters: number;
  /** Their first character's name, for the {{character}} field. */
  firstCharacter: string | null;
  /** Has paid for anything (tokens, Pro or a model). */
  bought: boolean;
  /** The last day they opened a Marketplace model's page (YYYY-MM-DD), if ever. */
  lastBrowse: string | null;
  tokens: number;
  proUntil: string | null;
  /** When they last spent tokens. */
  lastSpendAt: string | null;
  /** Their newest unpaid checkout, if nothing was paid after it. */
  openCheckoutAt: string | null;
  openCheckoutWhat: string | null;
  unsubscribed: boolean;
  /** Turned off New Drop emails in Settings → Emails. */
  dropsOff?: boolean;
  /** Turned off tips and check-ins (follow-ups) in Settings → Emails. */
  tipsOff?: boolean;
}

const DAY = 86_400_000;
const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

// ---------- Audience (Blasts → Who gets it) ----------

export const AUDIENCE_OPTIONS = {
  plan: [["all", "Everyone"], ["free", "Free"], ["pro", "Pro"], ["beta", "Beta Testers"], ["bought", "Bought before"]],
  joined: [["any", "Any time"], ["7d", "Last 7 days"], ["14d", "Last 14 days"], ["30d", "Last 30 days"], ["last_month", "Last month"], ["newest500", "500 newest"]],
  activity: [["any", "Any"], ["recent500", "500 most recently signed in"], ["browse100", "Last 100 to browse Marketplace"], ["away7d", "Not signed in for 7+ days"]],
  characters: [["any", "Any"], ["none", "No characters yet"], ["some", "Has characters"]],
} as const;

type Opt<K extends keyof typeof AUDIENCE_OPTIONS> = (typeof AUDIENCE_OPTIONS)[K][number][0];
export interface Audience {
  plan: Opt<"plan">;
  joined: Opt<"joined">;
  activity: Opt<"activity">;
  characters: Opt<"characters">;
}
export const DEFAULT_AUDIENCE: Audience = { plan: "all", joined: "any", activity: "any", characters: "any" };

export function parseAudience(v: unknown): Audience {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const pick = <K extends keyof typeof AUDIENCE_OPTIONS>(k: K): Opt<K> => {
    const ok = AUDIENCE_OPTIONS[k].map((x) => x[0]) as string[];
    return (ok.includes(o[k] as string) ? o[k] : DEFAULT_AUDIENCE[k]) as Opt<K>;
  };
  return { plan: pick("plan"), joined: pick("joined"), activity: pick("activity"), characters: pick("characters") };
}

/** Can be emailed at all: has an address, isn't an admin and hasn't unsubscribed. */
export const mailable = (p: CrmPerson) => !!p.email && !p.isAdmin && !p.unsubscribed;

/**
 * Everyone matching every filter. Unsubscribed people and admins are always left out. The "500 newest", "500 most
 * recently signed in" and "last 100 to browse" filters rank everyone who can be emailed, then keep the top N.
 */
export function pickAudience(people: CrmPerson[], a: Audience, now = Date.now()): CrmPerson[] {
  let list = people.filter((p) => mailable(p) && !p.dropsOff);
  list = list.filter((p) => {
    switch (a.plan) {
      case "free": return p.plan === "free";
      case "pro": return p.plan === "pro";
      case "beta": return p.plan === "beta";
      case "bought": return p.bought;
      default: return true;
    }
  });
  const created = (p: CrmPerson) => ms(p.createdAt);
  if (a.joined === "7d" || a.joined === "14d" || a.joined === "30d") {
    const days = Number.parseInt(a.joined, 10);
    list = list.filter((p) => created(p) >= now - days * DAY);
  } else if (a.joined === "last_month") {
    const d = new Date(now);
    const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
    const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    list = list.filter((p) => created(p) >= start && created(p) < end);
  } else if (a.joined === "newest500") {
    list = [...list].sort((x, y) => created(y) - created(x)).slice(0, 500);
  }
  if (a.activity === "recent500") {
    list = list.filter((p) => !!p.lastSignIn).sort((x, y) => ms(y.lastSignIn) - ms(x.lastSignIn)).slice(0, 500);
  } else if (a.activity === "browse100") {
    list = list.filter((p) => !!p.lastBrowse).sort((x, y) => (y.lastBrowse! > x.lastBrowse! ? 1 : y.lastBrowse! < x.lastBrowse! ? -1 : 0)).slice(0, 100);
  } else if (a.activity === "away7d") {
    list = list.filter((p) => !p.lastSignIn || ms(p.lastSignIn) < now - 7 * DAY);
  }
  if (a.characters === "none") list = list.filter((p) => p.characters === 0);
  else if (a.characters === "some") list = list.filter((p) => p.characters > 0);
  return list;
}

// ---------- Price Drop audience ----------

/** Someone signed in who looked at (or hearted) a listing. views counts the days they opened her page. */
export interface ListingViewer {
  userId: string;
  views: number;
  /** The last day (YYYY-MM-DD, UTC) they opened her page; null when they only hearted her. */
  lastDay: string | null;
  liked: boolean;
}

export const VIEWED_OPTIONS = [["viewed", "Viewed her"], ["viewed_or_liked", "Viewed or liked"], ["anyone", "Anyone"]] as const;
export type ViewedFilter = (typeof VIEWED_OPTIONS)[number][0];
export const parseViewed = (v: unknown): ViewedFilter => (VIEWED_OPTIONS.some((o) => o[0] === v) ? (v as ViewedFilter) : "viewed");

/** A Price Drop's audience: the usual filters, plus "Viewed her" (the default). Stored in the blast's audience. */
export interface PriceAudience extends Audience {
  viewed: ViewedFilter;
}
export const parsePriceAudience = (v: unknown): PriceAudience => ({ ...parseAudience(v), viewed: parseViewed((v as { viewed?: unknown } | null)?.viewed) });

/** Who gets a Price Drop: pickAudience's people, narrowed to those who viewed (or hearted) her unless "Anyone". */
export function pickPriceAudience(people: CrmPerson[], a: PriceAudience, viewers: ListingViewer[], now = Date.now()): CrmPerson[] {
  const list = pickAudience(people, a, now);
  if (a.viewed === "anyone") return list;
  const keep = new Set(viewers.filter((v) => (a.viewed === "viewed_or_liked" ? v.liked || v.views > 0 : v.views > 0)).map((v) => v.userId));
  return list.filter((p) => keep.has(p.id));
}

/** Viewers, most interested first: hearted, then most days viewed, then most recent. */
export function rankViewers(viewers: ListingViewer[]): ListingViewer[] {
  return [...viewers].sort((x, y) => Number(y.liked) - Number(x.liked) || y.views - x.views || (y.lastDay ?? "").localeCompare(x.lastDay ?? ""));
}

// ---------- Alert rules ----------

export const RULES = [
  { kind: "signup_no_character", label: "Signed up, no character after 2 days", when: "2 days after sign-up", cooldownDays: 365 },
  { kind: "out_of_tokens", label: "Out of tokens for 3 days", when: "3 days after their last spend", cooldownDays: 30 },
  { kind: "left_checkout", label: "Left a checkout for 1 hour", when: "an hour after an unpaid checkout", cooldownDays: 14 },
  { kind: "pro_renews", label: "Pro ends in 3 days", when: "3 days before Pro ends", cooldownDays: 20 },
  { kind: "beta_checkin", label: "Beta Tester for 7 days", when: "a week after joining", cooldownDays: 365 },
  { kind: "inactive", label: "No sign-in for 14 days", when: "after 14 days away", cooldownDays: 60 },
] as const;
export type RuleKind = (typeof RULES)[number]["kind"];
export const isRuleKind = (k: unknown): k is RuleKind => RULES.some((r) => r.kind === k);

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Why this rule wants this person followed up, or null if it doesn't. */
export function ruleReason(kind: RuleKind, p: CrmPerson, now = Date.now()): string | null {
  const age = now - ms(p.createdAt);
  switch (kind) {
    case "signup_no_character":
      return p.characters === 0 && age >= 2 * DAY && age <= 30 * DAY ? "Signed up · no character yet" : null;
    case "out_of_tokens": {
      const since = now - ms(p.lastSpendAt);
      return p.tokens <= 0 && p.plan !== "pro" && since >= 3 * DAY && since <= 30 * DAY ? `Out of tokens · ${Math.floor(since / DAY)} days` : null;
    }
    case "left_checkout": {
      const since = now - ms(p.openCheckoutAt);
      return since >= 3_600_000 && since <= 3 * DAY ? `Left checkout${p.openCheckoutWhat ? ` · ${p.openCheckoutWhat}` : ""}` : null;
    }
    case "pro_renews": {
      const left = ms(p.proUntil) - now;
      return left > 0 && left <= 3 * DAY ? `Pro ends ${shortDate(p.proUntil!)}` : null;
    }
    case "beta_checkin":
      return p.plan === "beta" && age >= 7 * DAY ? "Beta check-in" : null;
    case "inactive": {
      const away = now - ms(p.lastSignIn);
      return age >= 14 * DAY && away >= 14 * DAY && away <= 90 * DAY ? `Away ${Math.floor(away / DAY)} days` : null;
    }
  }
}

export interface PastFollowup {
  user_id: string;
  kind: string;
  created_at: string;
}

/**
 * The follow-ups the enabled rules would add now. Someone already followed up for the same rule within its cooldown
 * (open or done) isn't added again; unsubscribed people, people who turned off tips, and admins never are.
 */
export function newFollowups(people: CrmPerson[], enabled: RuleKind[], past: PastFollowup[], now = Date.now()) {
  const last = new Map<string, number>();
  for (const f of past) {
    const k = `${f.user_id}:${f.kind}`;
    last.set(k, Math.max(last.get(k) ?? 0, ms(f.created_at)));
  }
  const out: { user_id: string; kind: RuleKind; reason: string }[] = [];
  for (const rule of RULES) {
    if (!enabled.includes(rule.kind)) continue;
    for (const p of people) {
      if (!mailable(p) || p.tipsOff) continue;
      const prev = last.get(`${p.id}:${rule.kind}`);
      if (prev && now - prev < rule.cooldownDays * DAY) continue;
      const reason = ruleReason(rule.kind, p, now);
      if (reason) out.push({ user_id: p.id, kind: rule.kind, reason });
    }
  }
  return out;
}

/** The template fields ({{first_name}} and friends) for one person. */
export function mergeDataFor(p: Pick<CrmPerson, "email" | "tokens" | "plan" | "firstCharacter" | "proUntil">): MergeData {
  return {
    first_name: firstNameFromEmail(p.email),
    email: p.email ?? "",
    tokens: String(p.tokens),
    plan: p.plan === "pro" ? "Pro" : p.plan === "beta" ? "Beta Tester" : "Free",
    character: p.firstCharacter ?? "",
    renew_date: p.proUntil ? new Date(p.proUntil).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "",
  };
}
