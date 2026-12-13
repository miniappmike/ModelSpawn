// Template fields ({{first_name}} and friends) and turning a template's plain-text body into email blocks.
// Pure: used by the server when sending and by the browser for previews.

export const FIELDS = ["first_name", "email", "tokens", "plan", "character", "renew_date"] as const;
export type Field = (typeof FIELDS)[number];
export type MergeData = Partial<Record<Field, string>>;

/** What a field shows when we don't know it for this person. */
const FALLBACK: Record<Field, string> = { first_name: "there", email: "", tokens: "0", plan: "Free", character: "your character", renew_date: "soon" };

/** "jordan.lee92@x.com" → "Jordan". Email addresses are all we have, so this is a best guess; "there" if it looks wrong. */
export function firstNameFromEmail(email: string | null | undefined): string {
  const local = (email ?? "").split("@")[0] ?? "";
  const word = local.split(/[._+\-\d]/).find((w) => w.length > 0) ?? "";
  if (word.length < 2 || word.length > 20 || !/^[a-z]+$/i.test(word)) return FALLBACK.first_name;
  return word[0].toUpperCase() + word.slice(1).toLowerCase();
}

/** Replaces every {{field}} with this person's value (or a sensible fallback). Unknown fields are left as typed. */
export function fillFields(text: string, data: MergeData): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (all, name: string) => {
    const key = name.toLowerCase() as Field;
    if (!FIELDS.includes(key)) return all;
    const v = data[key];
    return v && v.trim() ? v : FALLBACK[key];
  });
}

/** The fields a text uses, in order, once each. */
export function fieldsIn(text: string): Field[] {
  const out: Field[] = [];
  for (const m of text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)) {
    const k = m[1].toLowerCase() as Field;
    if (FIELDS.includes(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

export type Block = { type: "p"; text: string } | { type: "button"; label: string; href: string };

/**
 * A body becomes paragraphs (split on blank lines; single line breaks are kept) and buttons: a line on its own written
 * [[Label|/path]] or [[Label|https://...]]. Relative paths are made absolute with the site's address.
 */
export function bodyToBlocks(body: string, appUrl: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n");
    let para: string[] = [];
    const flush = () => {
      const text = para.join("\n").trim();
      if (text) blocks.push({ type: "p", text });
      para = [];
    };
    for (const line of lines) {
      const m = line.trim().match(/^\[\[([^|\]]{1,60})\|([^\]\s]{1,500})\]\]$/);
      if (m) {
        flush();
        const href = safeHref(m[2], appUrl);
        if (href) blocks.push({ type: "button", label: m[1].trim(), href });
        else para.push(line);
      } else para.push(line);
    }
    flush();
  }
  return blocks;
}

/** Only web links: a site path or an http(s) address. Anything else (javascript:, data:) is refused. */
export function safeHref(href: string, appUrl: string): string | null {
  const h = href.trim();
  if (h.startsWith("/") && !h.startsWith("//")) return appUrl.replace(/\/$/, "") + h;
  try {
    const u = new URL(h);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
