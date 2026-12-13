"use server";

import { requireUser } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { deleteAccount } from "@/lib/account-deletion";
import { entitlements } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/ratelimit";
import { RateLimitError } from "@/lib/errors";
import { DELETE_CONFIRM_WORD } from "@/lib/account";


/**
 * Permanently deletes the signed-in account and everything in it, then signs out. Needs the confirmation word typed
 * exactly. Admin accounts can't delete themselves here (so the site is never left without an admin by accident).
 */
export async function deleteMyAccount(confirmation: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { supabase, user } = await requireUser();
    if (confirmation !== DELETE_CONFIRM_WORD) return { ok: false, error: `Type ${DELETE_CONFIRM_WORD} to confirm.` };
    await enforceRateLimit(user.id, "delete-account", 3, 600);
    if ((await entitlements.planOf(user.id)) === "admin") return { ok: false, error: "Admin accounts can't be deleted here. Remove admin access first." };
    await deleteAccount(adminClient(), user.id);
    await supabase.auth.signOut().catch(() => {});
    return { ok: true };
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: `Too many tries. Try again in ${Math.ceil(e.retryAfterSeconds / 60)} min.` };
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't delete your account. Try again." };
  }
}

/**
 * Settings → Emails: which ModelSpawn emails you get. Turning anything on also lifts an unsubscribe (from the link in an
 * email). Turning both off is the same as unsubscribing.
 */
export async function saveEmailPrefs(input: { drops: boolean; tips: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { supabase, user } = await requireUser();
    const drops = input.drops === true;
    const tips = input.tips === true;
    const now = new Date().toISOString();
    const { error } = await supabase
      .from("email_prefs")
      .upsert({ user_id: user.id, drops, tips, unsubscribed_at: drops || tips ? null : now, updated_at: now }, { onConflict: "user_id" });
    if (error) return { ok: false, error: "Couldn't save. Try again." };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save." };
  }
}
