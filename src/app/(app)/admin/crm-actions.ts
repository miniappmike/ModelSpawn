"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { entitlements } from "@/lib/entitlements";
import { adminClient } from "@/lib/supabase/admin";
import { fillFields, firstNameFromEmail } from "@/lib/crm/merge";
import { dropEmail, dropSubject, followupEmail, parseSignature, priceDropEmail, type Signature } from "@/lib/crm/email-html";
import { GMAIL_DAILY_CAP, emailStatus, sendBlastEmails, sendDirect, type Attachment, type OutgoingEmail } from "@/lib/crm/mailer";
import {
  appUrl,
  flyerUrl,
  listingUrl,
  loadCrmPeople,
  loadCrmSettings,
  loadListingViewers,
  loadPersonHistory,
  mergeDataFor,
  openPixelUrl,
  parseAttachments,
  unsubscribeUrl,
  type BlastKind,
  type TemplateAttachment,
} from "@/lib/crm/data";
import { isRuleKind, parseAudience, parsePriceAudience, pickAudience, pickPriceAudience, type ListingViewer } from "@/lib/crm/people";
import { isDropped, priceDropLine, priceDropSubject } from "@/lib/crm/price-drop";
import { parseFrame } from "@/lib/crm/flyer";
import { warmFlyer } from "@/lib/crm/flyer-cache";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_FILES_BYTES = 15 * 1024 * 1024;
const ICONS = ["user", "bolt", "cart", "note", "clock", "check"];

async function requireAdmin() {
  const { user } = await requireUser();
  if ((await entitlements.planOf(user.id)) !== "admin") throw new Error("Admins only.");
  return user;
}

const fail = (e: unknown, fallback: string): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : fallback });
const missingTables = (msg: string | undefined) => !!msg && /crm_|email_prefs|does not exist|schema cache/i.test(msg);
const dbError = (msg: string | undefined, fallback: string) => (missingTables(msg) ? "Run migration 0043 in Supabase first." : fallback);
const safeName = (n: string) => n.replace(/[^\w.\- ()]+/g, "_").slice(0, 120) || "file";

// ---------- Templates ----------

export async function saveTemplate(input: { id?: string; name: string; subject: string; body: string; icon?: string }): Promise<Result<{ id: string }>> {
  try {
    await requireAdmin();
    const name = input.name.trim().slice(0, 80);
    const subject = input.subject.trim().slice(0, 200);
    if (!name || !subject) return { ok: false, error: "Give it a name and a subject." };
    const row = { name, subject, body: input.body.slice(0, 20000), icon: ICONS.includes(input.icon ?? "") ? input.icon! : "note", updated_at: new Date().toISOString() };
    const db = adminClient();
    if (input.id) {
      if (!UUID.test(input.id)) return { ok: false, error: "That template couldn't be found." };
      const { error } = await db.from("crm_templates").update(row).eq("id", input.id);
      if (error) return { ok: false, error: dbError(error.message, "Couldn't save the template.") };
      revalidatePath("/admin");
      return { ok: true, id: input.id };
    }
    const { data, error } = await db.from("crm_templates").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: dbError(error?.message, "Couldn't save the template.") };
    revalidatePath("/admin");
    return { ok: true, id: data.id as string };
  } catch (e) {
    return fail(e, "Couldn't save the template.");
  }
}

export async function deleteTemplate(id: string): Promise<Result> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "That template couldn't be found." };
    const db = adminClient();
    const { data } = await db.from("crm_templates").select("attachments").eq("id", id).maybeSingle();
    const files = parseAttachments(data?.attachments).map((a) => a.path);
    const { error } = await db.from("crm_templates").delete().eq("id", id);
    if (error) return { ok: false, error: "Couldn't remove the template." };
    if (files.length) await db.storage.from("crm-files").remove(files);
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't remove the template.");
  }
}

export async function duplicateTemplate(id: string): Promise<Result<{ id: string }>> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "That template couldn't be found." };
    const db = adminClient();
    const { data: t } = await db.from("crm_templates").select("name, subject, body, icon, attachments").eq("id", id).maybeSingle();
    if (!t) return { ok: false, error: "That template couldn't be found." };
    // Its files are copied too, so removing one template never breaks the other.
    const attachments: TemplateAttachment[] = [];
    for (const a of parseAttachments(t.attachments)) {
      const path = `templates/${randomUUID()}/${safeName(a.name)}`;
      const { error } = await db.storage.from("crm-files").copy(a.path, path);
      if (!error) attachments.push({ ...a, path });
    }
    const { data, error } = await db
      .from("crm_templates")
      .insert({ name: `${t.name} (copy)`.slice(0, 80), subject: t.subject, body: t.body, icon: t.icon, attachments })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "Couldn't duplicate the template." };
    revalidatePath("/admin");
    return { ok: true, id: data.id as string };
  } catch (e) {
    return fail(e, "Couldn't duplicate the template.");
  }
}

/** Adds files to a template; they go out with every email that uses it. */
export async function addTemplateFiles(form: FormData): Promise<Result<{ attachments: TemplateAttachment[] }>> {
  try {
    await requireAdmin();
    const id = String(form.get("templateId") ?? "");
    if (!UUID.test(id)) return { ok: false, error: "Save the template first." };
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const db = adminClient();
    const { data: t } = await db.from("crm_templates").select("attachments").eq("id", id).maybeSingle();
    if (!t) return { ok: false, error: "That template couldn't be found." };
    const current = parseAttachments(t.attachments);
    const total = current.reduce((n, a) => n + a.size, 0) + files.reduce((n, f) => n + f.size, 0);
    if (total > MAX_FILES_BYTES) return { ok: false, error: "Attachments can be 15 MB in total." };
    for (const f of files) {
      const path = `templates/${randomUUID()}/${safeName(f.name)}`;
      const { error } = await db.storage.from("crm-files").upload(path, f, { contentType: f.type || "application/octet-stream" });
      if (error) return { ok: false, error: dbError(error.message, `Couldn't upload ${f.name}.`) };
      current.push({ path, name: f.name.slice(0, 120), size: f.size, type: f.type || "application/octet-stream" });
    }
    await db.from("crm_templates").update({ attachments: current, updated_at: new Date().toISOString() }).eq("id", id);
    revalidatePath("/admin");
    return { ok: true, attachments: current };
  } catch (e) {
    return fail(e, "Couldn't add the files.");
  }
}

export async function removeTemplateFile(input: { templateId: string; path: string }): Promise<Result<{ attachments: TemplateAttachment[] }>> {
  try {
    await requireAdmin();
    if (!UUID.test(input.templateId)) return { ok: false, error: "That template couldn't be found." };
    const db = adminClient();
    const { data: t } = await db.from("crm_templates").select("attachments").eq("id", input.templateId).maybeSingle();
    const current = parseAttachments(t?.attachments);
    if (!current.some((a) => a.path === input.path)) return { ok: false, error: "That file isn't on this template." };
    const next = current.filter((a) => a.path !== input.path);
    await db.from("crm_templates").update({ attachments: next, updated_at: new Date().toISOString() }).eq("id", input.templateId);
    await db.storage.from("crm-files").remove([input.path]);
    revalidatePath("/admin");
    return { ok: true, attachments: next };
  } catch (e) {
    return fail(e, "Couldn't remove the file.");
  }
}

// ---------- Alert rules, follow-ups, notes ----------

export async function saveRule(input: { kind: string; enabled: boolean; templateId: string | null }): Promise<Result> {
  try {
    await requireAdmin();
    if (!isRuleKind(input.kind)) return { ok: false, error: "That rule doesn't exist." };
    if (input.templateId && !UUID.test(input.templateId)) return { ok: false, error: "Pick a template." };
    const { error } = await adminClient()
      .from("crm_rules")
      .upsert({ kind: input.kind, enabled: input.enabled === true, template_id: input.templateId || null, updated_at: new Date().toISOString() }, { onConflict: "kind" });
    if (error) return { ok: false, error: dbError(error.message, "Couldn't save the rule.") };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't save the rule.");
  }
}

export async function snoozeFollowup(input: { id: string; days: number }): Promise<Result> {
  try {
    await requireAdmin();
    const days = Math.min(30, Math.max(1, Math.round(input.days)));
    if (!UUID.test(input.id)) return { ok: false, error: "That follow-up couldn't be found." };
    await adminClient().from("crm_followups").update({ due_at: new Date(Date.now() + days * 86_400_000).toISOString() }).eq("id", input.id);
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't snooze it.");
  }
}

export async function finishFollowup(id: string): Promise<Result> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "That follow-up couldn't be found." };
    await adminClient().from("crm_followups").update({ status: "done", done_at: new Date().toISOString() }).eq("id", id);
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't mark it done.");
  }
}

export async function addFollowup(input: { userId: string; days: number; reason: string }): Promise<Result> {
  try {
    await requireAdmin();
    if (!UUID.test(input.userId)) return { ok: false, error: "Pick someone." };
    const days = Math.min(60, Math.max(0, Math.round(input.days)));
    const { error } = await adminClient()
      .from("crm_followups")
      .insert({ user_id: input.userId, kind: "manual", reason: (input.reason.trim() || "Follow up").slice(0, 200), due_at: new Date(Date.now() + days * 86_400_000).toISOString() });
    if (error) return { ok: false, error: dbError(error.message, "Couldn't add the follow-up.") };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't add the follow-up.");
  }
}

export async function saveNote(input: { userId: string; note: string }): Promise<Result> {
  try {
    await requireAdmin();
    if (!UUID.test(input.userId)) return { ok: false, error: "That person couldn't be found." };
    const { error } = await adminClient().from("crm_notes").upsert({ user_id: input.userId, note: input.note.slice(0, 4000), updated_at: new Date().toISOString() });
    if (error) return { ok: false, error: dbError(error.message, "Couldn't save the note.") };
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't save the note.");
  }
}

export async function getPersonHistory(userId: string) {
  await requireAdmin();
  if (!UUID.test(userId)) return null;
  return loadPersonHistory(userId);
}

// ---------- Signature and switches ----------

async function saveConfig(patch: Record<string, unknown>) {
  const db = adminClient();
  const { data, error: readError } = await db.from("crm_settings").select("config").eq("id", 1).maybeSingle();
  if (readError) return readError.message;
  const config = { ...((data?.config ?? {}) as Record<string, unknown>), ...patch };
  const { error } = await db.from("crm_settings").upsert({ id: 1, config, updated_at: new Date().toISOString() });
  return error?.message ?? null;
}

export async function saveSignature(input: Signature): Promise<Result<{ signature: Signature }>> {
  try {
    await requireAdmin();
    const signature = parseSignature(input);
    const err = await saveConfig({ signature });
    if (err) return { ok: false, error: dbError(err, "Couldn't save the signature.") };
    revalidatePath("/admin");
    return { ok: true, signature };
  } catch (e) {
    return fail(e, "Couldn't save the signature.");
  }
}

/** A picture for the signature (a logo or a signature saved as an image). Returns its public link. */
export async function uploadSignatureImage(form: FormData): Promise<Result<{ url: string }>> {
  try {
    await requireAdmin();
    const f = form.get("file");
    if (!(f instanceof File) || !f.size) return { ok: false, error: "Pick a picture." };
    const ext = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[f.type];
    if (!ext) return { ok: false, error: "Use a PNG, JPG, GIF or WebP picture." };
    if (f.size > 2 * 1024 * 1024) return { ok: false, error: "Signature pictures can be 2 MB at most." };
    const path = `signature/${randomUUID()}.${ext}`;
    const { error } = await adminClient().storage.from("crm-files").upload(path, f, { contentType: f.type });
    if (error) return { ok: false, error: dbError(error.message, "Couldn't upload the picture.") };
    return { ok: true, url: `${appUrl()}/api/email/asset/${path}` };
  } catch (e) {
    return fail(e, "Couldn't upload the picture.");
  }
}

export async function setRemindDrops(on: boolean): Promise<Result> {
  try {
    await requireAdmin();
    const err = await saveConfig({ remindDrops: on === true });
    if (err) return { ok: false, error: dbError(err, "Couldn't save.") };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't save.");
  }
}

/** Price Drop's "Remind me when a price drops" switch (the nudge on Follow-ups). */
export async function setRemindPriceDrops(on: boolean): Promise<Result> {
  try {
    await requireAdmin();
    const err = await saveConfig({ remindPriceDrops: on === true });
    if (err) return { ok: false, error: dbError(err, "Couldn't save.") };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't save.");
  }
}

/** Blasts → Save as audience. Saved audiences show as one-tap chips. */
export async function saveAudience(input: { name: string; audience: unknown }): Promise<Result> {
  try {
    await requireAdmin();
    const name = input.name.trim().slice(0, 40);
    if (!name) return { ok: false, error: "Name the audience." };
    const { data } = await adminClient().from("crm_settings").select("config").eq("id", 1).maybeSingle();
    const prev = Array.isArray((data?.config as Record<string, unknown> | null)?.audiences) ? ((data!.config as Record<string, unknown>).audiences as { name: string }[]) : [];
    const audiences = [...prev.filter((a) => a.name !== name), { name, audience: parseAudience(input.audience) }].slice(-12);
    const err = await saveConfig({ audiences });
    if (err) return { ok: false, error: dbError(err, "Couldn't save the audience.") };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't save the audience.");
  }
}

export async function removeAudience(name: string): Promise<Result> {
  try {
    await requireAdmin();
    const { data } = await adminClient().from("crm_settings").select("config").eq("id", 1).maybeSingle();
    const prev = Array.isArray((data?.config as Record<string, unknown> | null)?.audiences) ? ((data!.config as Record<string, unknown>).audiences as { name: string }[]) : [];
    const err = await saveConfig({ audiences: prev.filter((a) => a.name !== name) });
    if (err) return { ok: false, error: "Couldn't remove it." };
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't remove it.");
  }
}

// ---------- Sending follow-ups ----------

async function filesFromForm(form: FormData, templateId: string | null, keepTemplateFiles: string[]): Promise<Attachment[] | string> {
  const db = adminClient();
  const out: Attachment[] = [];
  let total = 0;
  if (templateId && keepTemplateFiles.length) {
    const { data: t } = await db.from("crm_templates").select("attachments").eq("id", templateId).maybeSingle();
    for (const a of parseAttachments(t?.attachments).filter((a) => keepTemplateFiles.includes(a.path))) {
      const { data } = await db.storage.from("crm-files").download(a.path);
      if (!data) return `Couldn't read ${a.name}. Remove it and try again.`;
      const buf = Buffer.from(await data.arrayBuffer());
      total += buf.length;
      out.push({ filename: a.name, content: buf, contentType: a.type });
    }
  }
  for (const f of form.getAll("files")) {
    if (!(f instanceof File) || !f.size) continue;
    total += f.size;
    out.push({ filename: safeName(f.name), content: Buffer.from(await f.arrayBuffer()), contentType: f.type || undefined });
  }
  if (total > MAX_FILES_BYTES) return "Attachments can be 15 MB in total.";
  return out;
}

/**
 * Sends one follow-up email from the Gmail: the template's fields are filled in for this person, the signature and
 * unsubscribe link are added, and it's logged in Sent. Optionally adds a follow-up to try again in N days.
 */
export async function sendCrmEmail(form: FormData): Promise<Result> {
  try {
    await requireAdmin();
    const userId = String(form.get("userId") ?? "");
    const templateId = String(form.get("templateId") ?? "") || null;
    const followupId = String(form.get("followupId") ?? "") || null;
    const subjectRaw = String(form.get("subject") ?? "").trim();
    const bodyRaw = String(form.get("body") ?? "");
    const againDays = Math.min(30, Math.max(0, Number.parseInt(String(form.get("againDays") ?? "0"), 10) || 0));
    const keep = form.getAll("keepFile").map(String);
    if (!UUID.test(userId)) return { ok: false, error: "Pick who it's to." };
    if (templateId && !UUID.test(templateId)) return { ok: false, error: "Pick a template." };
    if (!subjectRaw || !bodyRaw.trim()) return { ok: false, error: "Add a subject and a message." };
    if (!emailStatus().gmail && !emailStatus().resend) return { ok: false, error: "Email isn't connected yet: add RESEND_API_KEY and EMAIL_BLAST_FROM (or GMAIL_APP_PASSWORD) in Vercel." };

    const people = await loadCrmPeople();
    if (!people) return { ok: false, error: "Run migration 0043 in Supabase first." };
    const person = people.find((p) => p.id === userId);
    if (!person?.email) return { ok: false, error: "That person has no email address." };
    if (person.unsubscribed) return { ok: false, error: "They unsubscribed, so they can't be emailed from the CRM." };
    if (person.tipsOff) return { ok: false, error: "They turned off tips and check-ins in their settings." };

    const files = await filesFromForm(form, templateId, keep);
    if (typeof files === "string") return { ok: false, error: files };
    const data = mergeDataFor(person);
    const subject = fillFields(subjectRaw, data).slice(0, 200);
    const settings = await loadCrmSettings();
    const db = adminClient();
    const { data: row, error } = await db
      .from("crm_emails")
      .insert({ user_id: person.id, to_email: person.email, subject, kind: "followup", template_id: templateId, status: "sending" })
      .select("id")
      .single();
    if (error || !row) return { ok: false, error: dbError(error?.message, "Couldn't send. Try again.") };
    const unsub = unsubscribeUrl(person.id);
    const { html, text } = followupEmail({
      body: fillFields(bodyRaw, data),
      appUrl: appUrl(),
      signature: settings.signature.onFollowups ? settings.signature : null,
      unsubscribeUrl: unsub,
      openPixelUrl: openPixelUrl(row.id as string),
    });
    const sent = await sendDirect({ to: person.email, subject, html, text, attachments: files, unsubscribeUrl: unsub });
    await db
      .from("crm_emails")
      .update(sent.ok ? { status: "sent", provider: sent.provider, sent_at: new Date().toISOString() } : { status: "failed", error: sent.error })
      .eq("id", row.id);
    if (!sent.ok) return { ok: false, error: `Couldn't send: ${sent.error}` };

    if (followupId && UUID.test(followupId)) await db.from("crm_followups").update({ status: "done", done_at: new Date().toISOString() }).eq("id", followupId);
    if (againDays > 0)
      await db.from("crm_followups").insert({ user_id: person.id, kind: "manual", reason: `No reply? ${subject}`.slice(0, 200), due_at: new Date(Date.now() + againDays * 86_400_000).toISOString(), template_id: templateId });
    if (templateId) {
      const { data: t } = await db.from("crm_templates").select("uses").eq("id", templateId).maybeSingle();
      if (t) await db.from("crm_templates").update({ uses: ((t.uses as number) ?? 0) + 1 }).eq("id", templateId);
    }
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't send.");
  }
}

/** Sends the email to the admin's own address, with their own details in the fields. */
export async function sendTestEmail(form: FormData): Promise<Result<{ to: string }>> {
  try {
    const admin = await requireAdmin();
    if (!admin.email) return { ok: false, error: "Your account has no email address." };
    if (!emailStatus().gmail && !emailStatus().resend) return { ok: false, error: "Email isn't connected yet: add RESEND_API_KEY and EMAIL_BLAST_FROM (or GMAIL_APP_PASSWORD) in Vercel." };
    const templateId = String(form.get("templateId") ?? "") || null;
    if (templateId && !UUID.test(templateId)) return { ok: false, error: "Pick a template." };
    const subjectRaw = String(form.get("subject") ?? "").trim() || "Test";
    const bodyRaw = String(form.get("body") ?? "");
    const files = await filesFromForm(form, templateId, form.getAll("keepFile").map(String));
    if (typeof files === "string") return { ok: false, error: files };
    const people = await loadCrmPeople();
    const me = people?.find((p) => p.id === admin.id);
    const data = mergeDataFor(me ?? { email: admin.email, tokens: 0, plan: "free", firstCharacter: null, proUntil: null });
    const settings = await loadCrmSettings();
    const subject = `[Test] ${fillFields(subjectRaw, data)}`.slice(0, 200);
    const { html, text } = followupEmail({ body: fillFields(bodyRaw, data), appUrl: appUrl(), signature: settings.signature.onFollowups ? settings.signature : null, unsubscribeUrl: `${appUrl()}/unsubscribe?u=test` });
    const sent = await sendDirect({ to: admin.email, subject, html, text, attachments: files });
    await adminClient().from("crm_emails").insert({ user_id: admin.id, to_email: admin.email, subject, kind: "test", template_id: templateId, status: sent.ok ? "sent" : "failed", provider: sent.ok ? sent.provider : null, error: sent.ok ? null : sent.error, sent_at: sent.ok ? new Date().toISOString() : null });
    return sent.ok ? { ok: true, to: admin.email } : { ok: false, error: `Couldn't send: ${sent.error}` };
  } catch (e) {
    return fail(e, "Couldn't send the test.");
  }
}

// ---------- New Drop and Price Drop blasts ----------

export interface BlastDraft {
  id?: string;
  /** "drop" (New Drop, the default) or "price" (Price Drop). */
  kind?: BlastKind;
  listingId: string;
  imagePath: string | null;
  imageBucket: "marketplace-previews" | "crm-files";
  frame: unknown;
  audience: unknown;
}

/** Keeps the blast being set up saved, so its flyer picture (and the preview) always shows the latest choices. */
export async function saveBlastDraft(input: BlastDraft): Promise<Result<{ id: string; version: string }>> {
  try {
    const user = await requireAdmin();
    if (!UUID.test(input.listingId)) return { ok: false, error: "Pick a model." };
    const db = adminClient();
    const price = input.kind === "price";
    const { data: listing } = await db.from("marketplace_listings").select(price ? "id, name, price_cents, price_drop_from_cents" : "id, name").eq("id", input.listingId).maybeSingle();
    if (!listing) return { ok: false, error: price ? "Run migration 0049 in Supabase first." : "That model isn't on the Marketplace." };
    const l = listing as unknown as { name: string; price_cents?: number; price_drop_from_cents?: number | null };
    if (price && !isDropped(l.price_drop_from_cents, l.price_cents!)) return { ok: false, error: "Her price hasn't dropped." };
    if (input.imagePath) {
      const okPath =
        input.imageBucket === "crm-files"
          ? /^blasts\/[0-9a-f-]{36}\.(png|jpe?g|webp)$/i.test(input.imagePath)
          : !!(await db.from("listing_images").select("id").eq("listing_id", input.listingId).eq("storage_path", input.imagePath).maybeSingle()).data;
      if (!okPath) return { ok: false, error: "That photo isn't one of hers." };
    }
    const now = new Date().toISOString();
    const row = {
      listing_id: input.listingId,
      image_path: input.imagePath,
      image_bucket: input.imageBucket === "crm-files" ? "crm-files" : "marketplace-previews",
      frame: parseFrame(input.frame),
      audience: price ? parsePriceAudience(input.audience) : parseAudience(input.audience),
      subject: price ? priceDropSubject(l.name, l.price_cents!) : dropSubject(l.name),
      updated_at: now,
      // Only Price Drops write the 0049 columns, so New Drop keeps working before that migration.
      ...(price ? { kind: "price", price_from_cents: l.price_drop_from_cents, price_to_cents: l.price_cents } : {}),
    };
    if (input.id) {
      if (!UUID.test(input.id)) return { ok: false, error: "That blast couldn't be found." };
      const { data, error } = await db.from("crm_blasts").update(row).eq("id", input.id).eq("status", "draft").select("id").maybeSingle();
      if (error) return { ok: false, error: dbError(error.message, "Couldn't save.") };
      if (data) return { ok: true, id: input.id, version: String(Date.parse(now)) };
    }
    const { data, error } = await db.from("crm_blasts").insert({ ...row, created_by: user.id }).select("id").single();
    if (error || !data) return { ok: false, error: dbError(error?.message, "Couldn't save.") };
    return { ok: true, id: data.id as string, version: String(Date.parse(now)) };
  } catch (e) {
    return fail(e, "Couldn't save.");
  }
}

/** A photo uploaded for the flyer instead of one of her listing photos. */
export async function uploadBlastPhoto(form: FormData): Promise<Result<{ path: string; url: string }>> {
  try {
    await requireAdmin();
    const f = form.get("file");
    if (!(f instanceof File) || !f.size) return { ok: false, error: "Pick a photo." };
    const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[f.type];
    if (!ext) return { ok: false, error: "Use a PNG, JPG or WebP photo." };
    if (f.size > 15 * 1024 * 1024) return { ok: false, error: "Photos can be 15 MB at most." };
    const path = `blasts/${randomUUID()}.${ext}`;
    const db = adminClient();
    const { error } = await db.storage.from("crm-files").upload(path, f, { contentType: f.type });
    if (error) return { ok: false, error: dbError(error.message, "Couldn't upload the photo.") };
    const { data } = await db.storage.from("crm-files").createSignedUrl(path, 3600 * 6);
    return { ok: true, path, url: data?.signedUrl ?? "" };
  } catch (e) {
    return fail(e, "Couldn't upload the photo.");
  }
}

type SendBlast = { id: string; listing_id: string; status: string; audience: unknown; updated_at: string; total: number; sent_count: number; failed_count: number; kind: BlastKind; price_from_cents: number | null; price_to_cents: number | null };
type SendListing = { id: string; name: string; status: string; price_cents: number; price_drop_from_cents: number | null };

async function loadBlastForSend(id: string): Promise<{ blast: SendBlast; listing: SendListing } | null> {
  const db = adminClient();
  const cols = "id, listing_id, status, audience, updated_at, total, sent_count, failed_count";
  let { data, error } = await db.from("crm_blasts").select(`${cols}, kind, price_from_cents, price_to_cents`).eq("id", id).maybeSingle();
  if (error) ({ data } = await db.from("crm_blasts").select(cols).eq("id", id).maybeSingle());
  const raw = data as (Omit<SendBlast, "kind" | "price_from_cents" | "price_to_cents"> & Partial<SendBlast>) | null;
  if (!raw?.listing_id) return null;
  const blast: SendBlast = { ...raw, kind: raw.kind === "price" ? "price" : "drop", price_from_cents: raw.price_from_cents ?? null, price_to_cents: raw.price_to_cents ?? null };
  const lcols = "id, name, status, price_cents";
  let l = await db.from("marketplace_listings").select(`${lcols}, price_drop_from_cents`).eq("id", blast.listing_id).maybeSingle();
  if (l.error) l = (await db.from("marketplace_listings").select(lcols).eq("id", blast.listing_id).maybeSingle()) as typeof l;
  if (!l.data) return null;
  const listing = l.data as unknown as SendListing;
  return { blast, listing: { ...listing, price_drop_from_cents: listing.price_drop_from_cents ?? null } };
}

/** One person's blast email. For a Price Drop, viewer is what they did on her page (for the personal line). */
function blastEmailFor(b: SendBlast, listing: SendListing, sig: Signature, to: { userId: string | null; email: string; emailId: string | null; viewer?: ListingViewer | null }): OutgoingEmail {
  const unsub = to.userId ? unsubscribeUrl(to.userId) : null;
  const common = {
    name: listing.name,
    flyerUrl: flyerUrl(b.id, Date.parse(b.updated_at)),
    listingUrl: listingUrl(listing.id),
    appUrl: appUrl(),
    signature: sig.onBlasts ? sig : null,
    unsubscribeUrl: unsub,
    openPixelUrl: to.emailId ? openPixelUrl(to.emailId) : null,
  };
  if (b.kind === "price" && b.price_from_cents && b.price_to_cents) {
    const line = priceDropLine({ name: listing.name, fromCents: b.price_from_cents, toCents: b.price_to_cents, firstName: firstNameFromEmail(to.email), viewedDay: to.viewer?.lastDay ?? null });
    const { html, text } = priceDropEmail({ ...common, toCents: b.price_to_cents, line });
    return { to: to.email, subject: priceDropSubject(listing.name, b.price_to_cents), html, text, unsubscribeUrl: unsub };
  }
  const { html, text } = dropEmail(common);
  return { to: to.email, subject: dropSubject(listing.name), html, text, unsubscribeUrl: unsub };
}

/** A Price Drop's viewers of her, by user id (empty for a New Drop). */
async function viewersFor(loaded: { blast: SendBlast; listing: SendListing }): Promise<Map<string, ListingViewer>> {
  if (loaded.blast.kind !== "price") return new Map();
  const all = await loadListingViewers([loaded.listing.id]).catch(() => ({}) as Record<string, ListingViewer[]>);
  return new Map((all[loaded.listing.id] ?? []).map((v) => [v.userId, v]));
}

/** The blast, sent only to the admin. */
export async function sendBlastTest(id: string): Promise<Result<{ to: string }>> {
  try {
    const admin = await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "Pick a model first." };
    if (!admin.email) return { ok: false, error: "Your account has no email address." };
    const s = emailStatus();
    if (!s.gmail && !s.resend) return { ok: false, error: "Email isn't connected yet: add GMAIL_APP_PASSWORD (and RESEND_API_KEY for blasts) in Vercel." };
    const loaded = await loadBlastForSend(id);
    if (!loaded) return { ok: false, error: "Pick a model first." };
    const [settings, viewers] = await Promise.all([loadCrmSettings(), viewersFor(loaded), warmFlyer(id, Date.parse(loaded.blast.updated_at))]);
    // A test of a Price Drop reads as if you had viewed her yesterday, so you see the personal line.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const viewer = viewers.get(admin.id) ?? (loaded.blast.kind === "price" ? { userId: admin.id, views: 1, lastDay: yesterday, liked: false } : null);
    const m = blastEmailFor(loaded.blast, loaded.listing, settings.signature, { userId: admin.id, email: admin.email, emailId: null, viewer });
    // Tests go from the Gmail when it is connected, so they don't use up Resend's free monthly sends.
    const r = await sendDirect({ ...m, subject: `[Test] ${m.subject}` });
    await adminClient().from("crm_emails").insert({ user_id: admin.id, to_email: admin.email, subject: `[Test] ${m.subject}`, kind: "test", status: r.ok ? "sent" : "failed", provider: r.ok ? r.provider : null, error: r.ok ? null : r.error, sent_at: r.ok ? new Date().toISOString() : null });
    return r.ok ? { ok: true, to: admin.email } : { ok: false, error: r.error };
  } catch (e) {
    return fail(e, "Couldn't send the test.");
  }
}

/** Locks in who gets the blast (unsubscribed people and admins are always left out) and queues an email for each. */
export async function startBlast(id: string): Promise<Result<{ total: number }>> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "Pick a model first." };
    const s = emailStatus();
    if (!s.gmail && !s.resend) return { ok: false, error: "Email isn't connected yet: add RESEND_API_KEY and EMAIL_BLAST_FROM (or GMAIL_APP_PASSWORD) in Vercel." };
    const loaded = await loadBlastForSend(id);
    if (!loaded) return { ok: false, error: "Pick a model first." };
    if (loaded.blast.status !== "draft") return { ok: true, total: loaded.blast.total };
    if (loaded.listing.status !== "available") return { ok: false, error: "She isn't available on the Marketplace right now." };
    const db = adminClient();
    const price = loaded.blast.kind === "price";
    if (price) {
      const { price_cents: to, price_drop_from_cents: from } = loaded.listing;
      if (!isDropped(from, to)) return { ok: false, error: "Her price isn't lower than before anymore." };
      // Her price changed again since the draft was saved: the flyer and emails show the prices she has now.
      if (from !== loaded.blast.price_from_cents || to !== loaded.blast.price_to_cents) {
        const updated_at = new Date().toISOString();
        await db.from("crm_blasts").update({ price_from_cents: from, price_to_cents: to, subject: priceDropSubject(loaded.listing.name, to), updated_at }).eq("id", id).eq("status", "draft");
        loaded.blast = { ...loaded.blast, price_from_cents: from, price_to_cents: to, updated_at };
      }
    }
    const people = await loadCrmPeople();
    if (!people) return { ok: false, error: "Run migration 0043 in Supabase first." };
    const list = price ? pickPriceAudience(people, parsePriceAudience(loaded.blast.audience), [...(await viewersFor(loaded)).values()]) : pickAudience(people, parseAudience(loaded.blast.audience));
    if (!list.length) return { ok: false, error: price ? "Nobody who viewed her matches those filters." : "Nobody matches those filters." };
    await warmFlyer(id, Date.parse(loaded.blast.updated_at));
    // Claim the draft first, so pressing Send twice can't queue everyone twice.
    const { data: claimed } = await db.from("crm_blasts").update({ status: "sending", total: list.length }).eq("id", id).eq("status", "draft").select("id").maybeSingle();
    if (!claimed) return { ok: true, total: loaded.blast.total };
    const subject = price && loaded.blast.price_to_cents ? priceDropSubject(loaded.listing.name, loaded.blast.price_to_cents) : dropSubject(loaded.listing.name);
    for (let i = 0; i < list.length; i += 500) {
      const { error } = await db.from("crm_emails").insert(list.slice(i, i + 500).map((p) => ({ user_id: p.id, to_email: p.email!, subject, kind: "blast", blast_id: id, status: "queued" })));
      if (error) {
        await db.from("crm_emails").delete().eq("blast_id", id);
        await db.from("crm_blasts").update({ status: "draft", total: 0 }).eq("id", id);
        return { ok: false, error: "Couldn't queue the emails. Try again." };
      }
    }
    revalidatePath("/admin");
    return { ok: true, total: list.length };
  } catch (e) {
    return fail(e, "Couldn't start the blast.");
  }
}

/**
 * Sends the next batch of a blast's queued emails. The Blasts screen calls this until nothing is left. Someone who
 * unsubscribed after the blast started is skipped.
 */
export async function sendBlastBatch(id: string): Promise<Result<{ sent: number; failed: number; left: number; total: number; paused?: string }>> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "That blast couldn't be found." };
    const loaded = await loadBlastForSend(id);
    if (!loaded) return { ok: false, error: "That blast couldn't be found." };
    const db = adminClient();
    const s = emailStatus();
    let size = s.resend ? 100 : 20;
    let paused: string | undefined;
    if (!s.resend) {
      const since = new Date(Date.now() - 86_400_000).toISOString();
      const { count } = await db.from("crm_emails").select("id", { count: "exact", head: true }).eq("provider", "gmail").gte("sent_at", since);
      const room = GMAIL_DAILY_CAP - (count ?? 0);
      if (room <= 0) paused = "Gmail's daily limit is reached. Press Continue tomorrow to send the rest, or connect Resend for blasts.";
      size = Math.max(0, Math.min(size, room));
    }
    if (size > 0) {
      const { data: next } = await db.from("crm_emails").select("id").eq("blast_id", id).eq("status", "queued").order("created_at").limit(size);
      const ids = (next ?? []).map((r) => r.id as string);
      const { data: rows } = ids.length
        ? await db.from("crm_emails").update({ status: "sending" }).in("id", ids).eq("status", "queued").select("id, user_id, to_email")
        : { data: [] };
      if (rows?.length) {
        const [settings, viewers] = await Promise.all([loadCrmSettings(), viewersFor(loaded)]);
        const { data: prefs } = await db.from("email_prefs").select("user_id, unsubscribed_at, drops").in("user_id", rows.map((r) => r.user_id as string).filter(Boolean));
        const optedOut = new Set((prefs ?? []).filter((p) => !!p.unsubscribed_at || p.drops === false).map((p) => p.user_id as string));
        const skip = rows.filter((r) => optedOut.has(r.user_id as string));
        if (skip.length) await db.from("crm_emails").update({ status: "failed", error: "Unsubscribed before it was sent" }).in("id", skip.map((r) => r.id as string));
        const go = rows.filter((r) => !optedOut.has(r.user_id as string));
        const emails = go.map((r) =>
          blastEmailFor(loaded.blast, loaded.listing, settings.signature, {
            userId: r.user_id as string | null,
            email: r.to_email as string,
            emailId: r.id as string,
            viewer: viewers.get(r.user_id as string) ?? null,
          }),
        );
        const results = emails.length ? await sendBlastEmails(emails) : [];
        const now = new Date().toISOString();
        const okIds = go.filter((_, i) => results[i]?.ok).map((r) => r.id as string);
        if (okIds.length) await db.from("crm_emails").update({ status: "sent", provider: s.resend ? "resend" : "gmail", sent_at: now }).in("id", okIds);
        for (let i = 0; i < go.length; i++) {
          const r = results[i];
          if (r && !r.ok) await db.from("crm_emails").update({ status: "failed", error: r.error.slice(0, 300) }).eq("id", go[i].id);
        }
      }
    }
    const count = async (status: string) => (await db.from("crm_emails").select("id", { count: "exact", head: true }).eq("blast_id", id).eq("status", status)).count ?? 0;
    const [sent, failed, queued, sending] = await Promise.all([count("sent"), count("failed"), count("queued"), count("sending")]);
    // Emails left mid-send by a batch that was cut off (the tab closed) go back in the queue once nothing else is.
    if (!queued && sending && !paused) await db.from("crm_emails").update({ status: "queued" }).eq("blast_id", id).eq("status", "sending");
    const left = queued + sending;
    await db
      .from("crm_blasts")
      .update({ sent_count: sent, failed_count: failed, ...(left === 0 ? { status: "sent", sent_at: new Date().toISOString() } : {}) })
      .eq("id", id);
    if (left === 0) revalidatePath("/admin");
    return { ok: true, sent, failed, left, total: loaded.blast.total || sent + failed + left, paused };
  } catch (e) {
    return fail(e, "Couldn't send this batch.");
  }
}

/** Throws away a blast that was set up but never sent. */
export async function discardBlast(id: string): Promise<Result> {
  try {
    await requireAdmin();
    if (!UUID.test(id)) return { ok: false, error: "That blast couldn't be found." };
    await adminClient().from("crm_blasts").delete().eq("id", id).eq("status", "draft");
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return fail(e, "Couldn't discard it.");
  }
}
