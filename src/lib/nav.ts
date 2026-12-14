/**
 * The site's main menu, in the order you use it: the dashboard, Inject, Director, the Library (every image you've made;
 * it replaced Variants on December 13, since an image's Variants button opens Variants with that photo loaded), then
 * the Marketplace. Everything else is under More. The desktop tabs and the phone dock both
 * read this, so they always match.
 */
export const NAV = [
  { href: "/dashboard", label: "Dashboard", short: "Home" },
  { href: "/inject", label: "Inject", short: "Inject" },
  { href: "/director", label: "Director", short: "Director" },
  { href: "/library", label: "Library", short: "Library" },
  { href: "/marketplace", label: "Marketplace", short: "Market" },
] as const;
export type NavHref = (typeof NAV)[number]["href"];

/** The rest of the menu, under "More". (Group photo is Director or Inject with more characters added.) */
export const MORE_NAV = [
  { href: "/characters", label: "Characters" },
  { href: "/reference-sheet", label: "Create Model" },
  { href: "/variants", label: "Variants" },
  { href: "/likeness", label: "Likeness" },
  { href: "/art-to-real", label: "Art to Real" },
  { href: "/ugc", label: "UGC" },
] as const;

/**
 * The phone dock is the same menu: the five tabs, then More. With six slots there is room for about eight letters
 * under each icon, so the dock shows each tab's `short` name ("Home", "Market") instead of cutting the long one off.
 */
export const DOCK_NAV = NAV;
export const DOCK_MORE = MORE_NAV;
