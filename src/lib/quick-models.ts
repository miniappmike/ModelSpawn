/**
 * The quick model switcher: which image and text models a page's Image and Text model buttons offer.
 *
 * - Own keys (Pro): the person turns models on in Settings → API keys (`prefs.quickModels`); their Settings model for the
 *   job is always the first option (the default).
 * - Tokens (the platform's key): the admin's image model plus the extra ones in Admin → AI models
 *   (`serverImageChoices`). No text switch: the platform's text models stay the admin's main and failsafe.
 *
 * Safe to import in the browser: no secrets, pure functions.
 */

export const MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*){1,3}$/i;
export const MAX_QUICK_MODELS = 12;

export type QuickKind = "image" | "text";
export interface QuickEntry {
  id: string;
  on: boolean;
}
export type QuickModels = Record<QuickKind, QuickEntry[]>;

/** What a page's buttons offer. The first of each list is the default; an empty or one-item list shows no button. */
export interface ModelChoices {
  image: string[];
  text: string[];
  /** Who pays for images: their own key (they manage the list in Settings) or tokens (the admin's list). Text is always their own key. */
  imageSource: "own" | "tokens";
}

const readList = (v: unknown): QuickEntry[] => {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: QuickEntry[] = [];
  for (const e of v) {
    const id = typeof (e as QuickEntry)?.id === "string" ? (e as QuickEntry).id.trim() : "";
    if (!id || !MODEL_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, on: (e as QuickEntry).on !== false });
    if (out.length >= MAX_QUICK_MODELS) break;
  }
  return out;
};

export function readQuickModels(prefs: unknown): QuickModels {
  const q = (prefs as { quickModels?: Record<string, unknown> } | null)?.quickModels;
  return { image: readList(q?.image), text: readList(q?.text) };
}

/** The default first, then every model switched on, without repeats. */
export function switchOptions(def: string | undefined | null, entries: QuickEntry[] | string[] | undefined): string[] {
  const ids = (entries ?? []).map((e) => (typeof e === "string" ? e : e.on ? e.id : "")).filter(Boolean);
  return [...new Set([def ?? "", ...ids].map((s) => s.trim()).filter(Boolean))];
}

/** "bytedance/seedream-5.0-pro/edit" → "Seedream 5.0 Pro". For the buttons; the full ID is shown under it. */
export function modelLabel(id: string): string {
  const parts = id.split("/");
  const name = parts.length > 1 ? parts[1] : parts[0];
  return name
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => (w.length <= 3 && /^[a-z]+$/i.test(w) && !["pro", "max", "air", "lab"].includes(w.toLowerCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Pages are keyed by their first path segment, so /inject and /inject?x share one choice. */
export const pageKey = (pathname: string) => "/" + (pathname.split("/").filter(Boolean)[0] ?? "");

/**
 * The page's text model travels in a cookie (page → model), because prompt writing is started by many actions and one
 * streamed route. The server reads the page from the request's Referer and only uses a model on the person's list.
 */
export const TEXT_MODEL_COOKIE = "ms_tm";

export function parseTextCookie(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, m] of Object.entries(v)) if (k.startsWith("/") && typeof m === "string" && MODEL_ID_RE.test(m)) out[k] = m;
    return out;
  } catch {
    return {};
  }
}

/** The text model a request made from `referer` should use, if the page picked one that is still on the list. */
export function textModelForRequest(cookie: string | undefined, referer: string | null | undefined, allowed: string[]): string | null {
  if (!cookie || !referer) return null;
  let path: string;
  try {
    path = new URL(referer).pathname;
  } catch {
    return null;
  }
  const m = parseTextCookie(cookie)[pageKey(path)];
  return m && allowed.includes(m) ? m : null;
}
