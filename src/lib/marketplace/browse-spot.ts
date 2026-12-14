/**
 * Where a shopper was on the marketplace browse page: the card centred in the carousel (by listing id, so a new listing
 * or a changed sort can't move them to someone else) and how far down the page they had scrolled. Kept for this tab
 * only (sessionStorage), and only used when they come back to the same tab, sort, view and filters within 30 minutes.
 */
export interface BrowseSpot {
  /** The browse page's own query (tab, sort, view, filters), so a spot is only used on the same list. */
  list: string;
  /** The listing centred in the carousel (cards view). */
  listingId: string | null;
  /** Page scroll in pixels. */
  scrollY: number;
  at: number;
}

const KEY = "ms-market-spot";
const MAX_AGE = 30 * 60 * 1000;

export function saveBrowseSpot(spot: Omit<BrowseSpot, "at">) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...spot, at: Date.now() }));
  } catch {
    // Storage blocked: they start at the top, as before.
  }
}

/**
 * The saved spot for this list, or null when there is none, it's for another list, or it's too old. It's used once:
 * reading it clears it, so opening the marketplace later from the menu starts at the top as usual.
 */
export function readBrowseSpot(list: string, now = Date.now()): BrowseSpot | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const spot = JSON.parse(raw) as Partial<BrowseSpot>;
    if (spot.list !== list || typeof spot.at !== "number" || now - spot.at > MAX_AGE) return null;
    return {
      list,
      listingId: typeof spot.listingId === "string" ? spot.listingId : null,
      scrollY: typeof spot.scrollY === "number" && spot.scrollY > 0 ? spot.scrollY : 0,
      at: spot.at,
    };
  } catch {
    return null;
  }
}
