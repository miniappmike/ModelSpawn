import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/env";

// Sends CRM email. Follow-ups and tests go from the ModelSpawn Gmail (an app password, over SMTP). New Drop blasts go
// through Resend from a sender on modelspawn.com when it's set up, since a plain Gmail is capped at about 500
// recipients a day and bulk mail from it lands in spam; otherwise they fall back to the Gmail.

export interface Attachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: Attachment[];
  /** Adds the List-Unsubscribe headers (one-click unsubscribe in Gmail and Apple Mail). */
  unsubscribeUrl?: string | null;
}

export type SendResult = { ok: true; provider: "gmail" | "resend" } | { ok: false; error: string };

/** Gmail's own limit for a regular account is about 500 a day; blasts that fall back to it stop a bit under. */
export const GMAIL_DAILY_CAP = 450;

export function emailStatus() {
  return {
    gmail: !!env.GMAIL_APP_PASSWORD,
    resend: !!env.RESEND_API_KEY && !!env.EMAIL_BLAST_FROM,
    /** Where follow-ups come from: the Gmail, or the Resend sender when there's no Gmail password. */
    from: !env.GMAIL_APP_PASSWORD && env.RESEND_API_KEY && env.EMAIL_BLAST_FROM ? (env.EMAIL_BLAST_FROM.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_BLAST_FROM) : env.GMAIL_USER,
    blastFrom: env.RESEND_API_KEY && env.EMAIL_BLAST_FROM ? env.EMAIL_BLAST_FROM : env.GMAIL_USER,
  };
}

let transport: Transporter | null = null;
function gmail() {
  transport ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
    pool: true,
    maxConnections: 3,
  });
  return transport;
}

function listHeaders(unsubscribeUrl: string | null | undefined): Record<string, string> {
  if (!unsubscribeUrl) return {};
  return {
    "List-Unsubscribe": `<${unsubscribeUrl}>, <mailto:${env.GMAIL_USER}?subject=unsubscribe>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

const short = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/** One email from the Gmail. */
export async function sendViaGmail(m: OutgoingEmail): Promise<SendResult> {
  if (!env.GMAIL_APP_PASSWORD) return { ok: false, error: "Email isn't connected (GMAIL_APP_PASSWORD isn't set)." };
  try {
    await gmail().sendMail({
      from: { name: "ModelSpawn", address: env.GMAIL_USER },
      to: m.to,
      subject: m.subject,
      html: m.html,
      text: m.text,
      headers: listHeaders(m.unsubscribeUrl),
      attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    });
    return { ok: true, provider: "gmail" };
  } catch (e) {
    return { ok: false, error: short(e) };
  }
}

function resendBody(m: OutgoingEmail) {
  return {
    from: env.EMAIL_BLAST_FROM,
    to: [m.to],
    reply_to: env.GMAIL_USER,
    subject: m.subject,
    html: m.html,
    text: m.text,
    headers: listHeaders(m.unsubscribeUrl),
    attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
  };
}

/** Up to 100 emails in one Resend call. Returns a result per email, in order. */
export async function sendViaResendBatch(list: OutgoingEmail[]): Promise<SendResult[]> {
  if (!env.RESEND_API_KEY || !env.EMAIL_BLAST_FROM) return list.map(() => ({ ok: false, error: "Resend isn't set up." }));
  // The batch endpoint doesn't take attachments, so emails with files go one by one.
  if (list.some((m) => m.attachments?.length)) {
    const out: SendResult[] = [];
    for (const m of list) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify(resendBody(m)),
        });
        out.push(res.ok ? { ok: true, provider: "resend" } : { ok: false, error: `Resend ${res.status}: ${(await res.text()).slice(0, 200)}` });
      } catch (e) {
        out.push({ ok: false, error: short(e) });
      }
    }
    return out;
  }
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(list.map(resendBody)),
    });
    if (!res.ok) {
      const error = `Resend ${res.status}: ${(await res.text()).slice(0, 200)}`;
      return list.map(() => ({ ok: false, error }));
    }
    return list.map(() => ({ ok: true, provider: "resend" }));
  } catch (e) {
    const error = short(e);
    return list.map(() => ({ ok: false, error }));
  }
}

/**
 * One follow-up or test email: from the Gmail when its app password is set, otherwise through Resend (from
 * EMAIL_BLAST_FROM, replies to the Gmail).
 */
export async function sendDirect(m: OutgoingEmail): Promise<SendResult> {
  if (env.GMAIL_APP_PASSWORD) return sendViaGmail(m);
  if (env.RESEND_API_KEY && env.EMAIL_BLAST_FROM) return (await sendViaResendBatch([{ ...m, attachments: m.attachments?.length ? m.attachments : undefined }]))[0];
  return { ok: false, error: "Email isn't connected yet: add RESEND_API_KEY and EMAIL_BLAST_FROM (or GMAIL_APP_PASSWORD) in Vercel." };
}

/** Blast emails: through Resend when it's set up, otherwise one by one from the Gmail. */
export async function sendBlastEmails(list: OutgoingEmail[]): Promise<SendResult[]> {
  if (env.RESEND_API_KEY && env.EMAIL_BLAST_FROM) return sendViaResendBatch(list);
  const out: SendResult[] = [];
  for (const m of list) out.push(await sendViaGmail(m));
  return out;
}
