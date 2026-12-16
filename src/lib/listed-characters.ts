import "server-only";
import { adminClient } from "@/lib/supabase/admin";

/** Listing states in which a seller's character belongs to the marketplace, not to their own menus. */
export const LISTED_STATES = ["available", "reserved", "sold"] as const;

/**
 * Drops the characters that are on the marketplace (for sale, mid-checkout or sold) from a list of the person's own
 * characters, so they show in no character menu or grid (only admins can list one). Drafts and delisted characters stay.
 * The ids come from the person's own RLS-scoped read, so the service role only answers about their characters.
 * Any error leaves the list as it was: a menu with one character too many beats an empty one.
 */
export async function withoutListed<T extends { id: string }>(rows: T[] | null | undefined): Promise<T[]> {
  const list = rows ?? [];
  if (!list.length) return list;
  try {
    const { data, error } = await adminClient()
      .from("marketplace_listings")
      .select("source_character_id")
      .in("source_character_id", list.map((c) => c.id))
      .in("status", [...LISTED_STATES]);
    if (error) return list;
    const hidden = new Set((data ?? []).map((l) => l.source_character_id as string));
    return hidden.size ? list.filter((c) => !hidden.has(c.id)) : list;
  } catch {
    return list;
  }
}
