import "server-only";
import { adminClient } from "@/lib/supabase/admin";

/** Listing states in which a seller's character belongs to the marketplace, not to their own menus. */
export const LISTED_STATES = ["available", "reserved", "sold"] as const;

/**
 * Drops the characters that are on the marketplace (for sale, mid-checkout or sold) from a list of the person's own
 * characters, so they show in no character menu or grid (only admins can list one). Drafts and delisted characters stay.
 * The ids come from the person's own RLS-scoped read, so the service role only answers about their characters.
 * `keep` names listed characters to leave in anyway (the one picked by "Prompt with her").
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

/**
 * The characters a tool's menu shows: listed ones are left out, except the one the page was opened with
 * (`?character=<id>`, from "Prompt with her" on her Edit listing page), so that visit can use her.
 */
export function menuCharacters<T extends { id: string }>(rows: T[] | null | undefined, picked?: string): Promise<T[]> {
  return withoutListed(rows, picked ? [picked] : []);
}
