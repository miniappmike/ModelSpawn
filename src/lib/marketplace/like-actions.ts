"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { adminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/ratelimit";
import { RateLimitError } from "@/lib/errors";
import { entitlements } from "@/lib/entitlements";
import { currentLiker } from "@/lib/marketplace/likes";

export type LikeResult = { ok: true; liked: boolean; likes: number } | { ok: false; error: string };

/**
 * Hearts a persona. Everyone but admins hearts once and a second press takes it back; an admin's every press adds one
 * heart (checked here on the server, never trusted from the page). Open to everyone, signed in or not, so it's rate
 * limited per liker and per network address to keep the counts honest.
 */
export async function toggleLike(listingId: string): Promise<LikeResult> {
  const id = z.string().uuid().safeParse(listingId);
  if (!id.success) return { ok: false, error: "That persona couldn't be found." };
  try {
    const liker = (await currentLiker({ create: true }))!;
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const admin = liker.startsWith("u:") && (await entitlements.planOf(liker.slice(2))) === "admin";
    await enforceRateLimit(liker, admin ? "like-admin" : "like", admin ? 240 : 30, 60);
    if (!admin) await enforceRateLimit(`ip:${ip}`, "like-ip", 120, 60);
    const args = { p_listing: id.data, p_liker: liker };
    let { data, error } = await adminClient().rpc(admin ? "add_listing_like" : "toggle_listing_like", args);
    // Before migration 0045 there is no add_listing_like: admins heart once like everyone else.
    if (admin && error && /add_listing_like|PGRST202/.test(`${error.code} ${error.message}`)) ({ data, error } = await adminClient().rpc("toggle_listing_like", args));
    if (error) {
      if (/like_not_public/.test(error.message)) return { ok: false, error: "This persona isn't on the marketplace right now." };
      throw error;
    }
    const row = (Array.isArray(data) ? data[0] : data) as { liked: boolean; likes: number };
    return { ok: true, liked: row.liked, likes: row.likes };
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, error: "Slow down a little, then try again." };
    console.error("[marketplace] heart failed", e instanceof Error ? e.message : e);
    return { ok: false, error: "Couldn't save your heart. Try again." };
  }
}
