"use server";

import { env } from "@/env";
import { readUnsubscribeToken } from "@/lib/crm/unsubscribe-token";
import { setUnsubscribed } from "@/lib/crm/prefs";

type Result = { ok: true } | { ok: false; error: string };

/** The unsubscribe link in a CRM email. The token proves which person it is, so no sign-in is needed. */
export async function unsubscribeWithToken(token: string): Promise<Result> {
  const id = readUnsubscribeToken(token, env.ENCRYPTION_KEY);
  if (!id) return { ok: false, error: "This unsubscribe link isn't valid. Open it again from the email." };
  return (await setUnsubscribed(id, true)) ? { ok: true } : { ok: false, error: "Couldn't unsubscribe you. Try again." };
}

export async function resubscribeWithToken(token: string): Promise<Result> {
  const id = readUnsubscribeToken(token, env.ENCRYPTION_KEY);
  if (!id) return { ok: false, error: "This link isn't valid. Open it again from the email." };
  return (await setUnsubscribed(id, false)) ? { ok: true } : { ok: false, error: "Couldn't resubscribe you. Try again." };
}
