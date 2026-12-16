import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/supabase/admin";

/** Listing states in which a seller's character belongs to the marketplace, not to their own menus. */
export const LISTED_STATES = ["available", "reserved", "sold"] as const;

/**
 * Drops the characters that are on the marketplace (for sale, mid-checkout or sold) from a list of the person's own
 * characters, so they show in no character menu or grid (only admins can list one). Drafts and delisted characters stay.
 * The ids come from the person's own RLS-scoped read, so the service role only answers about their characters.
 * `keep` names listed characters to leave in anyway (the admin's "Use her in my tools" switch).
 * Any error leaves the list as it was: a menu with one character too many beats an empty one.
 */
export async function withoutListed<T extends { id: string }>(rows: T[] | null | undefined, keep: Iterable<string> = []): Promise<T[]> {
  const list = rows ?? [];
  if (!list.length) return list;
  try {
    const { data, error } = await adminClient()
      .from("marketplace_listings")
      .select("source_character_id")
      .in("source_character_id", list.map((c) => c.id))
      .in("status", [...LISTED_STATES]);
    if (error) return list;
    const kept = new Set(keep);
    const hidden = new Set((data ?? []).map((l) => l.source_character_id as string).filter((id) => !kept.has(id)));
    return hidden.size ? list.filter((c) => !hidden.has(c.id)) : list;
  } catch {
    return list;
  }
}

/** The settings key listing the listed characters an admin switched "Use her in my tools" on for. */
export const TOOLS_PREF = "toolsListed";

/** The character ids in a settings object's `toolsListed` list (anything else in it is ignored). */
export function toolsListedOf(prefs: unknown): string[] {
  const v = (prefs as Record<string, unknown> | null)?.[TOOLS_PREF];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/** The listed characters this person keeps in their tool menus. */
export async function toolsListed(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await supabase.from("user_settings").select("prefs").eq("user_id", userId).maybeSingle();
  return toolsListedOf(data?.prefs);
}

/** The characters a tool's menu shows: listed ones are left out unless "Use her in my tools" is on for her. */
export async function menuCharacters<T extends { id: string }>(supabase: SupabaseClient, userId: string, rows: T[] | null | undefined): Promise<T[]> {
  const keep = await toolsListed(supabase, userId).catch(() => []);
  return withoutListed(rows, keep);
}
