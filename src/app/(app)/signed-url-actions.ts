"use server";

import { createUserClient } from "@/lib/supabase/server";
import { parseSignedUrl } from "@/lib/signed-url";
import { env } from "@/env";

/** How long a re-signed link lasts. */
const FRESH_SECONDS = 3600;
/** Most links signed again in one call (a page full of expired thumbnails asks for them together). */
const MAX_PER_CALL = 60;

/**
 * Signs storage links again, so a Download or a picture on a page that has been open a while still works. Signed with
 * the person's own session, so storage's rules decide: they only get links to files they may read (their own folder,
 * their unexpired generations, what they bought). Links that aren't this project's storage, or can't be signed, come
 * back as null. With `download`, the link makes the browser save the file instead of showing it.
 */
export async function freshSignedUrls(urls: string[], download = false): Promise<(string | null)[]> {
  if (!Array.isArray(urls)) return [];
  const supabase = await createUserClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Signed out: nothing to sign (no redirect, since this also runs quietly behind a page).
  if (!user) return urls.map(() => null);
  const host = new URL(env.NEXT_PUBLIC_SUPABASE_URL).host;
  const list = urls.slice(0, MAX_PER_CALL).map((u) => {
    const p = typeof u === "string" ? parseSignedUrl(u) : null;
    return p && p.host === host ? p : null;
  });
  const out: (string | null)[] = urls.map(() => null);
  // Grouped by bucket, one signing call each.
  const byBucket = new Map<string, number[]>();
  list.forEach((p, i) => p && byBucket.set(p.bucket, [...(byBucket.get(p.bucket) ?? []), i]));
  await Promise.all(
    [...byBucket].map(async ([bucket, idx]) => {
      const storage = supabase.storage.from(bucket);
      if (download) {
        // createSignedUrls has no download option, so these are signed one by one (a click is one or a few files).
        await Promise.all(
          idx.map(async (i) => {
            const { data } = await storage.createSignedUrl(list[i]!.path, FRESH_SECONDS, { download: true });
            out[i] = data?.signedUrl ?? null;
          }),
        );
        return;
      }
      const { data } = await storage.createSignedUrls(idx.map((i) => list[i]!.path), FRESH_SECONDS);
      const signed = new Map((data ?? []).filter((d) => d.path && d.signedUrl && !d.error).map((d) => [d.path as string, d.signedUrl]));
      for (const i of idx) out[i] = signed.get(list[i]!.path) ?? null;
    }),
  );
  return out;
}
