import { bodyToBlocks, escapeHtml, safeHref, type Block } from "@/lib/crm/merge";
import { priceLabel } from "@/lib/crm/flyer";

// The HTML (and plain-text twin) of every CRM email. Email clients only understand old-fashioned HTML: tables, inline
// styles, no web fonts, no CSS classes. Dark, like the site; Gmail's own dark mode leaves it alone.

export interface Signature {
  name: string;
  title: string;
  links: string[];
  /** "brand" shows the ModelSpawn mark; "none" shows nothing. */
  logo: "brand" | "none";
  /** A signature pasted from Gmail (already cleaned with cleanSignatureHtml). Used instead of the fields above. */
  html: string;
  onFollowups: boolean;
  onBlasts: boolean;
}
export const EMPTY_SIGNATURE: Signature = { name: "MJ", title: "Founder, ModelSpawn", links: ["modelspawn.com"], logo: "brand", html: "", onFollowups: true, onBlasts: true };

export function parseSignature(v: unknown): Signature {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const str = (x: unknown, max: number, d: string) => (typeof x === "string" ? x.slice(0, max) : d);
  return {
    name: str(o.name, 80, EMPTY_SIGNATURE.name),
    title: str(o.title, 120, EMPTY_SIGNATURE.title),
    links: Array.isArray(o.links) ? o.links.filter((l): l is string => typeof l === "string" && !!l.trim()).map((l) => l.slice(0, 200)).slice(0, 4) : EMPTY_SIGNATURE.links,
    logo: o.logo === "none" ? "none" : "brand",
    html: cleanSignatureHtml(str(o.html, 20000, "")),
    onFollowups: o.onFollowups !== false,
    onBlasts: o.onBlasts !== false,
  };
}

const ALLOWED_TAGS = new Set(["a", "b", "strong", "i", "em", "u", "br", "p", "div", "span", "img", "table", "tbody", "tr", "td", "font", "small"]);
const ALLOWED_ATTRS = new Set(["href", "src", "alt", "width", "height", "style", "color", "align", "valign", "border", "cellpadding", "cellspacing"]);

/**
 * Keeps the harmless parts of a pasted signature: text, links, images, simple tables and inline styles. Scripts,
 * event handlers, forms and anything not on the short list above are dropped. Links must be http(s) or mailto,
 * images https.
 */
export function cleanSignatureHtml(html: string): string {
  if (!html.trim()) return "";
  let s = html.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style|iframe|object|embed|form|svg|math|template|noscript)[\s\S]*?<\/\1\s*>/gi, "");
  return s
    .replace(/<\/?([a-z][a-z0-9]*)\b([^>]*)>/gi, (tag, name: string, rest: string) => {
      const n = name.toLowerCase();
      if (!ALLOWED_TAGS.has(n)) return "";
      if (tag.startsWith("</")) return `</${n}>`;
      const attrs: string[] = [];
      for (const m of rest.matchAll(/([a-z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const a = m[1].toLowerCase();
        let v = m[3] ?? m[4] ?? m[5] ?? "";
        if (!ALLOWED_ATTRS.has(a)) continue;
        if (a === "href" && !/^(https?:|mailto:)/i.test(v.trim())) continue;
        if (a === "src" && !/^https:/i.test(v.trim())) continue;
        if (a === "style") v = v.replace(/expression\s*\(|url\s*\(|javascript:|@import|behavior\s*:/gi, "");
        attrs.push(`${a}="${v.replace(/"/g, "&quot;")}"`);
      }
      return `<${n}${attrs.length ? " " + attrs.join(" ") : ""}${n === "br" || n === "img" ? " /" : ""}>`;
    })
    .trim();
}

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";
const C = { bg: "#0e0e11", card: "#17171b", text: "#dedee5", dim: "#9a9aa6", faint: "#5d5d68", pink: "#e8265e", pinkText: "#ff7a9c", line: "#27272d" };

function signatureHtml(sig: Signature, appUrl: string): string {
  if (sig.html) return `<tr><td style="padding:18px 0 0;border-top:1px solid ${C.line};font-family:${FONT};font-size:13px;color:${C.text}">${sig.html}</td></tr>`;
  if (!sig.name && !sig.title && !sig.links.length) return "";
  const logo = sig.logo === "brand" ? `<td width="56" valign="middle" style="padding-right:12px"><img src="${appUrl}/icons/icon-192.png" width="44" height="44" alt="ModelSpawn" style="display:block;border-radius:12px;border:1px solid #34343c" /></td>` : "";
  const links = sig.links
    .map((l) => {
      const href = l.startsWith("@") ? `https://x.com/${encodeURIComponent(l.slice(1))}` : safeHref(/^https?:/i.test(l) || l.startsWith("/") ? l : `https://${l}`, appUrl);
      return href ? `<a href="${escapeHtml(href)}" style="color:${C.pinkText};text-decoration:none">${escapeHtml(l)}</a>` : escapeHtml(l);
    })
    .join(" &middot; ");
  return `<tr><td style="padding:18px 0 0;border-top:1px solid ${C.line}"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td valign="middle" style="font-family:${FONT};line-height:1.45">
    ${sig.name ? `<div style="color:#fafafc;font-weight:700;font-size:14px">${escapeHtml(sig.name)}</div>` : ""}
    ${sig.title ? `<div style="color:${C.dim};font-size:12.5px">${escapeHtml(sig.title)}</div>` : ""}
    ${links ? `<div style="font-size:12.5px">${links}</div>` : ""}
  </td></tr></table></td></tr>`;
}

function footerHtml(unsubscribeUrl: string | null): string {
  return `<tr><td align="center" style="padding:22px 0 6px;font-family:${FONT};font-size:11px;line-height:1.6;color:${C.faint}">
    ModelSpawn &middot; modelspawn.com${unsubscribeUrl ? `<br /><a href="${escapeHtml(unsubscribeUrl)}" style="color:${C.faint};text-decoration:underline">Unsubscribe</a>` : ""}
  </td></tr>`;
}

function blockHtml(b: Block): string {
  if (b.type === "button")
    return `<tr><td style="padding:6px 0 18px"><a href="${escapeHtml(b.href)}" style="display:inline-block;background:${C.pink};color:#ffffff;font-family:${FONT};font-weight:700;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">${escapeHtml(b.label)}</a></td></tr>`;
  return `<tr><td style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.text}">${escapeHtml(b.text).replace(/\n/g, "<br />")}</td></tr>`;
}

function shell(inner: string, preheader: string, openPixelUrl: string | null): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"></head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">${inner}</table>
</td></tr></table>${openPixelUrl ? `<img src="${escapeHtml(openPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />` : ""}
</body></html>`;
}

export interface FollowupEmailInput {
  body: string;
  appUrl: string;
  signature: Signature | null;
  unsubscribeUrl: string | null;
  openPixelUrl?: string | null;
}

/** A follow-up: the template's text (fields already filled), its buttons, the signature and the unsubscribe footer. */
export function followupEmail({ body, appUrl, signature, unsubscribeUrl, openPixelUrl = null }: FollowupEmailInput) {
  const blocks = bodyToBlocks(body, appUrl);
  const inner = `<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:26px 24px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${blocks.map(blockHtml).join("")}${signature ? signatureHtml(signature, appUrl) : ""}</table>
  </td></tr>${footerHtml(unsubscribeUrl)}`;
  const firstText = blocks.find((b) => b.type === "p");
  const html = shell(inner, firstText && firstText.type === "p" ? firstText.text.slice(0, 120) : "", openPixelUrl);
  return { html, text: textVersion(blocks, signature, unsubscribeUrl) };
}

export interface DropEmailInput {
  name: string;
  flyerUrl: string;
  listingUrl: string;
  appUrl: string;
  signature: Signature | null;
  unsubscribeUrl: string | null;
  openPixelUrl?: string | null;
}

/** A New Drop blast: the flyer picture (a link to her Marketplace page), one line, the signature, the footer. */
export function dropEmail({ name, flyerUrl, listingUrl, appUrl, signature, unsubscribeUrl, openPixelUrl = null }: DropEmailInput) {
  const line = `${name} is live on the Marketplace now. She's one of one: when she's sold, she's gone.`;
  const inner = `<tr><td><a href="${escapeHtml(listingUrl)}" style="display:block"><img src="${escapeHtml(flyerUrl)}" width="600" alt="New Drop: meet ${escapeHtml(name)}. View in Marketplace." style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:16px" /></a></td></tr>
  <tr><td style="padding:18px 4px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.text}">${escapeHtml(line)}</td></tr>
    <tr><td style="padding:0 0 18px"><a href="${escapeHtml(listingUrl)}" style="display:inline-block;background:${C.pink};color:#ffffff;font-family:${FONT};font-weight:700;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">View ${escapeHtml(name)} in the Marketplace</a></td></tr>
    ${signature ? signatureHtml(signature, appUrl) : ""}
  </table></td></tr>${footerHtml(unsubscribeUrl)}`;
  const html = shell(inner, line, openPixelUrl);
  const text = `New Drop: meet ${name}!\n\n${line}\n\nView in the Marketplace: ${listingUrl}\n${signatureText(signature)}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ""}\n`;
  return { html, text };
}

export interface PriceDropEmailInput extends Omit<DropEmailInput, "name"> {
  name: string;
  /** Her price now, for the picture's description and the button. */
  toCents: number;
  /** The personal line under the flyer (priceDropLine). */
  line: string;
}

/** A Price Drop blast: the Price Drop flyer, a line written for this person, the button, the signature, the footer. */
export function priceDropEmail({ name, toCents, line, flyerUrl, listingUrl, appUrl, signature, unsubscribeUrl, openPixelUrl = null }: PriceDropEmailInput) {
  const now = priceLabel(toCents);
  const inner = `<tr><td><a href="${escapeHtml(listingUrl)}" style="display:block"><img src="${escapeHtml(flyerUrl)}" width="600" alt="Price drop: ${escapeHtml(name)} is now ${escapeHtml(now)}. View in Marketplace." style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:16px" /></a></td></tr>
  <tr><td style="padding:18px 4px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="padding:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.6;color:${C.text}">${escapeHtml(line)}</td></tr>
    <tr><td style="padding:0 0 18px"><a href="${escapeHtml(listingUrl)}" style="display:inline-block;background:${C.pink};color:#ffffff;font-family:${FONT};font-weight:700;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">See ${escapeHtml(name)} at ${escapeHtml(now)}</a></td></tr>
    ${signature ? signatureHtml(signature, appUrl) : ""}
  </table></td></tr>${footerHtml(unsubscribeUrl)}`;
  const html = shell(inner, line, openPixelUrl);
  const text = `Price drop: ${name} is now ${now}.\n\n${line}\n\nSee her in the Marketplace: ${listingUrl}\n${signatureText(signature)}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ""}\n`;
  return { html, text };
}

/** The subject every New Drop email gets. */
export const dropSubject = (name: string) => `Meet ${name}! - New Drop | ModelSpawn`;

function signatureText(sig: Signature | null): string {
  if (!sig) return "";
  if (sig.html) return `\n\n--\n${sig.html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\n{3,}/g, "\n\n").trim()}`;
  return `\n\n--\n${[sig.name, sig.title, sig.links.join(" · ")].filter(Boolean).join("\n")}`;
}

function textVersion(blocks: Block[], sig: Signature | null, unsubscribeUrl: string | null): string {
  const body = blocks.map((b) => (b.type === "p" ? b.text : `${b.label}: ${b.href}`)).join("\n\n");
  return `${body}${signatureText(sig)}${unsubscribeUrl ? `\n\nUnsubscribe: ${unsubscribeUrl}` : ""}\n`;
}
