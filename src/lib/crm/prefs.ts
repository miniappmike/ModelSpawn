import "server-only";
import { adminClient } from "@/lib/supabase/admin";

// Someone's email choices (email_prefs). Unsubscribing turns off every marketing email from the CRM: New Drop blasts,
// tips and follow-ups. Account emails (sign-in links, receipts) are not affected.

export async function setUnsubscribed(userId: string, unsubscribed: boolean) {
  const now = new Date().toISOString();
  const row: Record<string, unknown> = unsubscribed
    ? { user_id: userId, unsubscribed_at: now, updated_at: now }
    : { user_id: userId, unsubscribed_at: null, drops: true, tips: true, updated_at: now };
  const { error } = await adminClient().from("email_prefs").upsert(row, { onConflict: "user_id" });
  return !error;
}

export async function isUnsubscribed(userId: string): Promise<boolean> {
  const { data } = await adminClient().from("email_prefs").select("unsubscribed_at").eq("user_id", userId).maybeSingle();
  return !!data?.unsubscribed_at;
}
