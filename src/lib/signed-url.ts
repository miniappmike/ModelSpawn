/**
 * Supabase signed links (`/storage/v1/object/sign/<bucket>/<path>?token=...`) stop working after the time they were
 * signed for, and then return a JSON error instead of the picture. Pages and pop-ups sign their pictures when they load,
 * so a page left open for a while holds dead links. These helpers spot such a link so it can be signed again.
 */
const SIGN_PREFIX = "/storage/v1/object/sign/";

/** The bucket and file path inside a signed storage link, or null for any other address. */
export function parseSignedUrl(raw: string): { host: string; bucket: string; path: string } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!url.pathname.startsWith(SIGN_PREFIX) || !url.searchParams.has("token")) return null;
  const [bucket, ...rest] = url.pathname.slice(SIGN_PREFIX.length).split("/");
  if (!bucket || !rest.length) return null;
  try {
    const path = rest.map(decodeURIComponent).join("/");
    if (!path || path.split("/").some((s) => !s || s === "." || s === "..")) return null;
    return { host: url.host, bucket: decodeURIComponent(bucket), path };
  } catch {
    return null;
  }
}

/** Seconds left on a signed link (from its token), or null when that can't be read. Negative once it has run out. */
export function signedUrlSecondsLeft(raw: string, now = Date.now()): number | null {
  if (!parseSignedUrl(raw)) return null;
  try {
    const token = new URL(raw).searchParams.get("token") ?? "";
    const part = token.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
    return typeof json.exp === "number" ? json.exp - Math.floor(now / 1000) : null;
  } catch {
    return null;
  }
}
