import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { FreshLinks } from "@/components/marketplace/fresh-links";
import { PersonaDetail } from "@/components/marketplace/persona-detail";
import { entitlements } from "@/lib/entitlements";
import { getLikeStates } from "@/lib/marketplace/likes";
import { getListingStats } from "@/lib/marketplace/stats";
import { marketQuery, parseFilter, parseSort, parseView } from "@/lib/marketplace/view";
import { getPublicListing, moreModelsFor, resolveListingKey } from "@/lib/marketplace/public-data";
import { listingPath } from "@/lib/marketplace/slug";
import { jsonLdScript, listingDescription, listingJsonLd, listingKeywords, listingTitle } from "@/lib/marketplace/listing-seo";
import { SITE_URL } from "@/lib/seo";
import { createUserClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// The address is her slug (/marketplace/sienna-rossi). Her id, or a slug from before a rename, redirects there for good.

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id: key } = await params;
  try {
    const found = await resolveListingKey(key);
    if (!found) return { title: "Marketplace" };
    const l = await getPublicListing(found.id);
    const path = listingPath(l);
    const title = listingTitle(l);
    const description = listingDescription(l);
    // Her link preview picture: share-image/route.tsx (her cover, name and price, 1200x630).
    const image = l.images.length ? [{ url: `${path}/share-image`, width: 1200, height: 630, alt: `${l.name} on the ModelSpawn marketplace` }] : undefined;
    return {
      title,
      description,
      keywords: listingKeywords(l),
      alternates: { canonical: path },
      openGraph: { type: "website", url: path, title: `${title} | ModelSpawn`, description, siteName: "ModelSpawn", images: image },
      twitter: { card: "summary_large_image", title: `${title} | ModelSpawn`, description, images: image },
    };
  } catch {
    return { title: "Marketplace" };
  }
}

export default async function PersonaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id: key }, sp] = await Promise.all([params, searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const [tab, sort, view] = [one(sp.tab), one(sp.sort), one(sp.view)];
  const filter = parseFilter(sp);
  const found = await resolveListingKey(key);
  if (!found) notFound();
  if (found.redirect && found.slug) {
    permanentRedirect(`/marketplace/${found.slug}${marketQuery({ tab: tab === "sold" ? "sold" : "available", sort: parseSort(sort), view: parseView(view), filter }) || ""}`);
  }
  const id = found.id;
  const listing = await getPublicListing(id);
  const supabase = await createUserClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const isAdmin = user ? (await entitlements.planOf(user.id)) === "admin" : false;
  const [likeStates, stats, more] = await Promise.all([getLikeStates([id]), getListingStats([id]), moreModelsFor(listing)]);
  const likes = likeStates[id] ?? { likes: 0, liked: false };
  const stat = stats[id] ?? { views: 0, likes: 0, rank: null };
  // Admins only: the character this listing came from, for the "Edit listing" link. Shoppers never get it (the column is
  // hidden from API users, so it is read with the service-role client, after the admin check above).
  const editHref = isAdmin ? await adminClient().from("marketplace_listings").select("source_character_id").eq("id", id).maybeSingle().then(({ data }) => (data?.source_character_id ? `/characters/${data.source_character_id}?list=1#marketplace` : null), () => null) : null;
  const backTab = tab === "sold" || listing.state === "sold" ? "sold" : "available";
  // The back arrow returns to the same tab, sort and view the shopper came from.
  const backHref = `/marketplace${marketQuery({ tab: backTab, sort: parseSort(sort), view: parseView(view), filter })}`;
  const shareImage = listing.images.length ? `${SITE_URL}${listingPath(listing)}/share-image` : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(listingJsonLd(listing, shareImage)) }} />
      <FreshLinks />
      <PersonaDetail key={id} more={more} listing={listing} likes={likes} stat={stat} isAdmin={isAdmin} editHref={editHref} signedIn={!!user} backHref={backHref} />
    </>
  );
}
