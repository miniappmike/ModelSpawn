import "server-only";
import { env } from "@/env";
import { adminClient } from "@/lib/supabase/admin";
import { MEDIA_BUCKET } from "@/lib/images";
import { cleanPathsFor } from "@/lib/crm/clean-photo";
import { newFollowups, parseAudience, RULES, type Audience, type CrmPerson, type CrmPlan, type RuleKind } from "@/lib/crm/people";
export { mergeDataFor } from "@/lib/crm/people";
import { parseSignature, type Signature } from "@/lib/crm/email-html";
import { unsubscribeToken } from "@/lib/crm/unsubscribe-token";

// What Admin → CRM reads, with the service role. Only call after checking the caller is an admin.

const DAY = 86_400_000;

export const appUrl = () => env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
export const unsubscribeUrl = (userId: string) => `${appUrl()}/unsubscribe?u=${unsubscribeToken(userId, env.ENCRYPTION_KEY)}`;
export const openPixelUrl = (emailId: string) => `${appUrl()}/api/email/open/${emailId}`;
export const flyerUrl = (blastId: string, version: string | number = "") => `${appUrl()}/api/email/flyer/${blastId}${version ? `?v=${version}` : ""}`;
export const listingUrl = (listingId: string) => `${appUrl()}/marketplace/${listingId}`;

/** Everyone, with what the CRM's filters and rules need. Null when migration 0043 hasn't been run. */
export async function loadCrmPeople(): Promise<CrmPerson[] | null> {
  const db = adminClient();
  const now = new Date().toISOString();
  const [profiles, auth, chars, lots, spends, orders, views, prefs] = await Promise.all([
    db.from("profiles").select("id, plan, is_admin, created_at, pro_until").limit(10000),
    db.auth.admin.listUsers({ perPage: 1000 }),
    db.from("characters").select("user_id, name, created_at").order("created_at").limit(50000),
    db.from("credit_lots").select("user_id, remaining, expires_at").gt("remaining", 0).limit(50000),
    db.from("credit_spends").select("user_id, created_at").gte("created_at", new Date(Date.now() - 31 * DAY).toISOString()).order("created_at", { ascending: false }).limit(50000),
    db.from("orders").select("user_id, kind, pack_id, status, provider, created_at, paid_at").gte("created_at", new Date(Date.now() - 365 * DAY).toISOString()).limit(50000),
    db.from("listing_views").select("viewer, day").like("viewer", "u:%").gte("day", new Date(Date.now() - 180 * DAY).toISOString().slice(0, 10)).limit(50000),
    db.from("email_prefs").select("user_id, unsubscribed_at, drops, tips").limit(50000),
  ]);
  if (prefs.error) return null;

  const users = new Map((auth.data?.users ?? []).map((u) => [u.id, u]));
  const charCount = new Map<string, number>();
  const firstChar = new Map<string, string>();
  for (const c of chars.data ?? []) {
    const id = c.user_id as string;
    charCount.set(id, (charCount.get(id) ?? 0) + 1);
    if (!firstChar.has(id)) firstChar.set(id, c.name as string);
  }
  const tokens = new Map<string, number>();
  for (const l of lots.data ?? []) if (!l.expires_at || (l.expires_at as string) > now) tokens.set(l.user_id as string, (tokens.get(l.user_id as string) ?? 0) + (l.remaining as number));
  const lastSpend = new Map<string, string>();
  for (const s of spends.data ?? []) if (!lastSpend.has(s.user_id as string)) lastSpend.set(s.user_id as string, s.created_at as string);
  const bought = new Set<string>();
  const lastPaid = new Map<string, string>();
  const openCheckout = new Map<string, { at: string; what: string }>();
  for (const o of orders.data ?? []) {
    const id = o.user_id as string | null;
    if (!id) continue;
    if (o.status === "paid") {
      if (o.provider === "telegram" || o.provider === "nowpayments" || o.provider === "base") bought.add(id);
      const at = (o.paid_at ?? o.created_at) as string;
      if (!lastPaid.has(id) || lastPaid.get(id)! < at) lastPaid.set(id, at);
    } else if (o.status === "pending") {
      const prev = openCheckout.get(id);
      const what = o.kind === "pro" ? "Pro" : o.kind === "persona" ? "a Marketplace model" : `${o.pack_id ?? "token"} pack`;
      if (!prev || prev.at < (o.created_at as string)) openCheckout.set(id, { at: o.created_at as string, what });
    }
  }
  const browse = new Map<string, string>();
  for (const v of views.data ?? []) {
    const id = (v.viewer as string).slice(2);
    if (!browse.has(id) || browse.get(id)! < (v.day as string)) browse.set(id, v.day as string);
  }
  const unsub = new Set((prefs.data ?? []).filter((p) => !!p.unsubscribed_at).map((p) => p.user_id as string));
  const dropsOff = new Set((prefs.data ?? []).filter((p) => p.drops === false).map((p) => p.user_id as string));
  const tipsOff = new Set((prefs.data ?? []).filter((p) => p.tips === false).map((p) => p.user_id as string));

  return (profiles.data ?? []).map((p) => {
    const id = p.id as string;
    const u = users.get(id);
    const proUntil = (p.pro_until as string | null) ?? null;
    const plan: CrmPlan = p.plan === "pro" || (!!proUntil && Date.parse(proUntil) > Date.now()) ? "pro" : p.plan === "beta" ? "beta" : "free";
    const checkout = openCheckout.get(id);
    const paidAfter = checkout && lastPaid.get(id) && lastPaid.get(id)! > checkout.at;
    return {
      id,
      email: u?.email ?? null,
      plan,
      isAdmin: p.is_admin === true,
      createdAt: (p.created_at as string) ?? u?.created_at ?? now,
      lastSignIn: u?.last_sign_in_at ?? null,
      characters: charCount.get(id) ?? 0,
      firstCharacter: firstChar.get(id) ?? null,
      bought: bought.has(id),
      lastBrowse: browse.get(id) ?? null,
      tokens: tokens.get(id) ?? 0,
      proUntil,
      lastSpendAt: lastSpend.get(id) ?? null,
      openCheckoutAt: checkout && !paidAfter ? checkout.at : null,
      openCheckoutWhat: checkout && !paidAfter ? checkout.what : null,
      unsubscribed: unsub.has(id),
      dropsOff: dropsOff.has(id),
      tipsOff: tipsOff.has(id),
    };
  });
}

export interface CrmSettings {
  signature: Signature;
  /** Show a nudge on Blasts when a model is listed that hasn't been blasted yet. */
  remindDrops: boolean;
  /** Blasts → Save as audience. */
  audiences: { name: string; audience: Audience }[];
}

export async function loadCrmSettings(): Promise<CrmSettings> {
  const { data } = await adminClient().from("crm_settings").select("config").eq("id", 1).maybeSingle();
  const c = (data?.config ?? {}) as Record<string, unknown>;
  const audiences = Array.isArray(c.audiences)
    ? (c.audiences as { name?: unknown; audience?: unknown }[]).filter((a) => typeof a?.name === "string").map((a) => ({ name: a.name as string, audience: parseAudience(a.audience) }))
    : [];
  return { signature: parseSignature(c.signature), remindDrops: c.remindDrops !== false, audiences };
}

export interface TemplateAttachment {
  path: string;
  name: string;
  size: number;
  type: string;
}
export interface CrmTemplate {
  id: string;
  name: string;
  subject: string;
  body: string;
  icon: string;
  attachments: TemplateAttachment[];
  uses: number;
  updated_at: string;
}

export const parseAttachments = (v: unknown): TemplateAttachment[] =>
  Array.isArray(v)
    ? v.filter((a): a is TemplateAttachment => !!a && typeof a === "object" && typeof (a as TemplateAttachment).path === "string" && typeof (a as TemplateAttachment).name === "string")
    : [];

export async function loadTemplates(): Promise<CrmTemplate[]> {
  const { data } = await adminClient().from("crm_templates").select("id, name, subject, body, icon, attachments, uses, updated_at").order("created_at");
  return (data ?? []).map((t) => ({ ...(t as Omit<CrmTemplate, "attachments">), attachments: parseAttachments(t.attachments) }));
}

export interface CrmRuleRow {
  kind: RuleKind;
  label: string;
  when: string;
  enabled: boolean;
  template_id: string | null;
  queued30d: number;
}

export async function loadRules(): Promise<CrmRuleRow[]> {
  const db = adminClient();
  const [rules, recent] = await Promise.all([
    db.from("crm_rules").select("kind, enabled, template_id"),
    db.from("crm_followups").select("kind").gte("created_at", new Date(Date.now() - 30 * DAY).toISOString()).limit(10000),
  ]);
  const byKind = new Map((rules.data ?? []).map((r) => [r.kind as string, r]));
  const counts = new Map<string, number>();
  for (const f of recent.data ?? []) counts.set(f.kind as string, (counts.get(f.kind as string) ?? 0) + 1);
  return RULES.map((r) => {
    const row = byKind.get(r.kind);
    return { kind: r.kind, label: r.label, when: r.when, enabled: row ? row.enabled === true : false, template_id: (row?.template_id as string | null) ?? null, queued30d: counts.get(r.kind) ?? 0 };
  });
}

/** Adds the follow-ups the enabled rules want now. Returns how many were added. */
export async function syncRuleFollowups(people: CrmPerson[]): Promise<number> {
  const db = adminClient();
  const [rules, past] = await Promise.all([
    db.from("crm_rules").select("kind, enabled, template_id"),
    db.from("crm_followups").select("user_id, kind, created_at").gte("created_at", new Date(Date.now() - 366 * DAY).toISOString()).limit(50000),
  ]);
  if (rules.error || past.error) return 0;
  const enabled = (rules.data ?? []).filter((r) => r.enabled).map((r) => r.kind as RuleKind);
  const tpl = new Map((rules.data ?? []).map((r) => [r.kind as string, (r.template_id as string | null) ?? null]));
  const add = newFollowups(people, enabled, (past.data ?? []) as { user_id: string; kind: string; created_at: string }[]);
  if (!add.length) return 0;
  const { error } = await db.from("crm_followups").insert(add.map((f) => ({ ...f, template_id: tpl.get(f.kind) ?? null })));
  return error ? 0 : add.length;
}

export interface CrmFollowup {
  id: string;
  user_id: string;
  kind: string;
  reason: string;
  due_at: string;
  template_id: string | null;
  created_at: string;
}

export async function loadOpenFollowups(): Promise<CrmFollowup[]> {
  const { data } = await adminClient().from("crm_followups").select("id, user_id, kind, reason, due_at, template_id, created_at").eq("status", "open").order("due_at").limit(500);
  return (data ?? []) as CrmFollowup[];
}

export interface CrmEmailRow {
  id: string;
  user_id: string | null;
  to_email: string;
  subject: string;
  kind: "followup" | "blast" | "test";
  status: string;
  error: string | null;
  opened_at: string | null;
  created_at: string;
  sent_at: string | null;
  blast_id: string | null;
}

export async function loadSent(limit = 200): Promise<CrmEmailRow[]> {
  const { data } = await adminClient()
    .from("crm_emails")
    .select("id, user_id, to_email, subject, kind, status, error, opened_at, created_at, sent_at, blast_id")
    .neq("kind", "blast")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as CrmEmailRow[];
}

export async function loadPersonHistory(userId: string) {
  const db = adminClient();
  const [emails, note, done] = await Promise.all([
    db.from("crm_emails").select("id, subject, kind, status, opened_at, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
    db.from("crm_notes").select("note").eq("user_id", userId).maybeSingle(),
    db.from("crm_followups").select("id, reason, status, created_at, done_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
  ]);
  return { emails: emails.data ?? [], note: (note.data?.note as string) ?? "", followups: done.data ?? [] };
}

export interface BlastListing {
  id: string;
  name: string;
  priceCents: number;
  publishedAt: string | null;
  photos: { path: string; url: string }[];
  blasted: boolean;
}

/** Models on the Marketplace right now (newest first) with their preview photos, for Blasts. */
export async function loadBlastListings(): Promise<BlastListing[]> {
  const db = adminClient();
  const { data: listings } = await db
    .from("marketplace_listings")
    .select("id, name, price_cents, published_at, created_at")
    .in("status", ["available", "reserved"])
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(30);
  const rows = listings ?? [];
  if (!rows.length) return [];
  const [imgs, blasts] = await Promise.all([
    db.from("listing_images").select("listing_id, storage_path, sort_order").in("listing_id", rows.map((r) => r.id)).order("sort_order"),
    db.from("crm_blasts").select("listing_id").eq("status", "sent").in("listing_id", rows.map((r) => r.id)),
  ]);
  const paths = (imgs.data ?? []).map((i) => i.storage_path as string);
  // Show the clean picture behind each watermarked preview (what the email uses), or the preview when there is none.
  const clean = await cleanPathsFor(rows.map((r) => r.id as string)).catch(() => new Map<string, string>());
  const plain = paths.filter((p) => !clean.has(p));
  const [{ data: signed }, { data: signedClean }] = await Promise.all([
    plain.length ? db.storage.from("marketplace-previews").createSignedUrls(plain, 3600) : Promise.resolve({ data: [] }),
    clean.size ? db.storage.from(MEDIA_BUCKET).createSignedUrls([...new Set(clean.values())], 3600) : Promise.resolve({ data: [] }),
  ]);
  const cleanUrl = new Map((signedClean ?? []).map((s) => [s.path, s.signedUrl]));
  const url = new Map<string | null, string>((signed ?? []).flatMap((s) => (s.signedUrl ? [[s.path, s.signedUrl] as const] : [])));
  for (const [preview, original] of clean) if (cleanUrl.get(original)) url.set(preview, cleanUrl.get(original)!);
  const blasted = new Set((blasts.data ?? []).map((b) => b.listing_id as string));
  return rows.map((l) => ({
    id: l.id as string,
    name: l.name as string,
    priceCents: l.price_cents as number,
    publishedAt: (l.published_at as string | null) ?? (l.created_at as string),
    photos: (imgs.data ?? []).filter((i) => i.listing_id === l.id && url.get(i.storage_path as string)).map((i) => ({ path: i.storage_path as string, url: url.get(i.storage_path as string)! })),
    blasted: blasted.has(l.id as string),
  }));
}

export interface BlastRow {
  id: string;
  listing_id: string | null;
  image_path: string | null;
  image_bucket: string;
  frame: { x: number; y: number; zoom: number };
  audience: unknown;
  status: "draft" | "sending" | "sent";
  total: number;
  sent_count: number;
  failed_count: number;
  created_at: string;
  sent_at: string | null;
  updated_at: string;
  name?: string;
}

export async function loadBlasts(): Promise<BlastRow[]> {
  const db = adminClient();
  const { data } = await db.from("crm_blasts").select("id, listing_id, image_path, image_bucket, frame, audience, status, total, sent_count, failed_count, created_at, sent_at, updated_at").order("created_at", { ascending: false }).limit(30);
  const ids = [...new Set((data ?? []).map((b) => b.listing_id as string | null).filter((x): x is string => !!x))];
  const { data: names } = ids.length ? await db.from("marketplace_listings").select("id, name").in("id", ids) : { data: [] };
  const name = new Map((names ?? []).map((n) => [n.id as string, n.name as string]));
  return (data ?? []).map((b) => ({ ...(b as BlastRow), name: b.listing_id ? name.get(b.listing_id as string) : undefined }));
}
