/** Readable listing addresses (/marketplace/sienna-rossi). Plain helpers, safe in client and server code. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_BASE = 60;

export const isUuid = (s: string) => UUID.test(s);
export const isSlug = (s: string) => SLUG.test(s) && s.length <= 80;

/** "Sienna Rossi" -> "sienna-rossi", "Zoë  O'Neil!" -> "zoe-o-neil". Never empty ("model" when nothing is left). */
export function slugify(name: string): string {
  const s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_BASE)
    .replace(/-+$/g, "");
  return s || "model";
}

/** The base without a "-2" style suffix the collision rule added: "sienna-rossi-3" -> "sienna-rossi". */
export function slugBase(slug: string): string {
  return slug.replace(/-\d+$/, "");
}

/** True when this slug already fits the name (the name's slug, maybe with a -N the collision rule added). */
export function slugFitsName(slug: string | null | undefined, name: string): boolean {
  if (!slug) return false;
  const base = slugify(name);
  return slug === base || (slug.startsWith(`${base}-`) && /^\d+$/.test(slug.slice(base.length + 1)));
}

/** The first free address for this name: "sienna", then "sienna-2", "sienna-3"... `taken` is every slug in use. */
export function freeSlug(name: string, taken: Iterable<string>): string {
  const base = slugify(name);
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Her page's path: the slug when she has one, otherwise her id (which redirects once she gets a slug). */
export function listingPath(l: { id: string; slug?: string | null }): string {
  return `/marketplace/${l.slug || l.id}`;
}

/** "Anastasia Valentina Montgomery-Rousseau" -> ["Anastasia", "Valentina Montgomery-Rousseau"]. */
export function splitName(name: string): [string, string] {
  const n = name.trim().replace(/\s+/g, " ");
  const i = n.indexOf(" ");
  return i < 0 ? [n, ""] : [n.slice(0, i), n.slice(i + 1)];
}
