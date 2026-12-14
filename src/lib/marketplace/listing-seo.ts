/**
 * What search engines and link previews get for a marketplace model's page: the meta description, keywords, and the
 * structured data (schema.org Product + BreadcrumbList) Google reads for price, availability and her looks.
 * Plain functions of the public listing, so tests can check them.
 */
import { SITE_URL } from "@/lib/seo";
import { listingPath } from "./slug";
import { formatPrice, type PublicListing } from "./view";

type SeoListing = Pick<PublicListing, "id" | "slug" | "name" | "priceCents" | "state" | "tagline" | "bio" | "tags" | "publishedAt"> & { looks?: Looks | null };

/** Her looks: the picked ones (public_profile.looks) first, then any tag written "<value> hair", "<value> eyes" or "<value> skin". */
export type Looks = { hair?: string; eyes?: string; skin?: string };

const LOOK = /^(.{1,20}?)\s+(hair|eyes?|skin(?:\s+tone)?)$/i;

export function looksFrom(tags: string[], looks?: Looks | null): Looks {
  const out: Looks = { ...(looks ?? {}) };
  for (const t of tags) {
    const m = LOOK.exec(t.trim());
    if (!m) continue;
    const kind = m[2].toLowerCase().startsWith("eye") ? "eyes" : m[2].toLowerCase().startsWith("skin") ? "skin" : "hair";
    out[kind] ??= m[1].trim();
  }
  return out;
}

/** "red hair, green eyes, olive skin" (lower case, in that order), or "" when none are known. */
export function looksPhrase(l: Looks): string {
  return [l.hair && `${l.hair} hair`, l.eyes && `${l.eyes} eyes`, l.skin && `${l.skin} skin`].filter(Boolean).join(", ").toLowerCase();
}

/** Cuts at a word boundary so the description fits a search result (about 160 characters). */
function clip(s: string, max = 160): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).replace(/[\s,.;:–-]+$/, "")}…`;
}

const sentence = (s: string) => (s && !/[.!?…]$/.test(s.trim()) ? `${s.trim()}.` : s.trim());

/** The page title before the site's " | ModelSpawn" suffix. */
export function listingTitle(l: SeoListing): string {
  return l.state === "sold" ? `${l.name} · Sold AI Model` : `${l.name} · AI Model for Sale`;
}

/**
 * Leads with her name and looks (what people search for), then her tagline, then the offer:
 * "Sienna Rossi: red hair, green eyes. Rooftop golden hour. A one-of-a-kind AI model for sale for $149, sold to one owner only."
 */
export function listingDescription(l: SeoListing, looks: Looks = looksFrom(l.tags, l.looks)): string {
  const phrase = looksPhrase(looks);
  const head = phrase ? `${l.name}: ${phrase}.` : `${l.name}.`;
  const offer =
    l.state === "sold"
      ? "A one-of-a-kind AI model on ModelSpawn, now sold to her one owner."
      : `A one-of-a-kind AI model for sale on ModelSpawn for ${formatPrice(l.priceCents)}, sold to one owner only.`;
  const tagline = sentence(l.tagline || l.bio.split(/(?<=[.!?])\s/)[0] || "");
  const full = [head, tagline, offer].filter(Boolean).join(" ");
  // Keep the offer whole when it fits; drop the tagline first when space is short.
  return full.length <= 160 ? full : clip([head, offer].join(" ").length <= 160 ? `${head} ${offer}` : full);
}

/** Her tags and looks, then the words people use for this kind of page. Duplicates (any case) removed. */
export function listingKeywords(l: SeoListing, looks: Looks = looksFrom(l.tags, l.looks)): string[] {
  const words = [l.name, ...l.tags, ...looksPhrase(looks).split(", ").filter(Boolean), "AI model", "AI influencer", "virtual model", "AI persona for sale"];
  const seen = new Set<string>();
  return words.filter((w) => {
    const k = w.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** schema.org Product (with Offer and her looks as properties) and a BreadcrumbList, as one JSON-LD graph. */
export function listingJsonLd(l: SeoListing, image: string | null, looks: Looks = looksFrom(l.tags, l.looks)) {
  const url = `${SITE_URL}${listingPath(l)}`;
  const props = (
    [
      ["Hair color", looks.hair],
      ["Eye color", looks.eyes],
      ["Skin tone", looks.skin],
    ] as const
  ).flatMap(([name, value]) => (value ? [{ "@type": "PropertyValue", name, value }] : []));
  const product = {
    "@type": "Product",
    "@id": `${url}#product`,
    name: l.name,
    description: listingDescription(l, looks),
    url,
    sku: l.id,
    ...(image ? { image: [image] } : {}),
    brand: { "@type": "Brand", name: "ModelSpawn" },
    category: "AI models",
    ...(l.tags.length ? { keywords: l.tags.join(", ") } : {}),
    ...(props.length ? { additionalProperty: props } : {}),
    offers: {
      "@type": "Offer",
      url,
      price: (l.priceCents / 100).toFixed(2),
      priceCurrency: "USD",
      availability: l.state === "sold" ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: "ModelSpawn", url: SITE_URL },
    },
  };
  const crumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Marketplace", item: `${SITE_URL}/marketplace` },
      { "@type": "ListItem", position: 2, name: l.name, item: url },
    ],
  };
  return { "@context": "https://schema.org", "@graph": [product, crumbs] };
}

/** JSON for a <script type="application/ld+json">, safe to put in HTML (no "</script>" can break out). */
export function jsonLdScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
