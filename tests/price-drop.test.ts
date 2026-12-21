import { describe, expect, it } from "vitest";
import { dropPercent, isDropped, nextDrop, priceDropLine, priceDropSubject, viewedWhen } from "@/lib/crm/price-drop";
import { DEFAULT_AUDIENCE, parsePriceAudience, pickPriceAudience, rankViewers, type CrmPerson, type ListingViewer } from "@/lib/crm/people";
import { EMPTY_SIGNATURE, priceDropEmail } from "@/lib/crm/email-html";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 21, 12);
const none = { fromCents: null, droppedAt: null };

describe("nextDrop", () => {
  it("starts a drop from the price people saw", () => {
    expect(nextDrop(none, 14900, 9900, NOW)).toEqual({ fromCents: 14900, droppedAt: new Date(NOW).toISOString() });
  });
  it("keeps the first price when it drops again soon after", () => {
    const first = { fromCents: 14900, droppedAt: new Date(NOW - 3 * DAY).toISOString() };
    expect(nextDrop(first, 12900, 9900, NOW).fromCents).toBe(14900);
  });
  it("starts over from the current price after a month", () => {
    const old = { fromCents: 14900, droppedAt: new Date(NOW - 40 * DAY).toISOString() };
    expect(nextDrop(old, 12900, 9900, NOW).fromCents).toBe(12900);
  });
  it("keeps the drop on a small raise and ends it at the old price", () => {
    const d = { fromCents: 14900, droppedAt: new Date(NOW - DAY).toISOString() };
    expect(nextDrop(d, 9900, 11900, NOW)).toBe(d);
    expect(nextDrop(d, 9900, 14900, NOW)).toEqual(none);
    expect(nextDrop(none, 9900, 14900, NOW)).toEqual(none);
  });
});

describe("wording", () => {
  it("shows the percent, the subject and when they looked", () => {
    expect(dropPercent(14900, 9900)).toBe(34);
    expect(isDropped(14900, 9900)).toBe(true);
    expect(isDropped(null, 9900)).toBe(false);
    expect(priceDropSubject("Sienna", 9900)).toBe("Sienna just dropped to $99 | ModelSpawn");
    expect(viewedWhen("2026-12-21", NOW)).toBe("today");
    expect(viewedWhen("2026-12-20", NOW)).toBe("yesterday");
    expect(viewedWhen("2026-12-18", NOW)).toBe("on Dec 18");
  });
  it("writes the personal line for viewers and others", () => {
    expect(priceDropLine({ name: "Sienna", fromCents: 14900, toCents: 9900, firstName: "Jordan", viewedDay: "2026-12-20", now: NOW })).toBe(
      "Hey Jordan, you checked out Sienna yesterday. Her price just dropped from $149 to $99. She's one of one: when she's sold, she's gone.",
    );
    expect(priceDropLine({ name: "Sienna", fromCents: 14900, toCents: 9900, firstName: "there", viewedDay: null })).toMatch(/^Hey there, Sienna's price just dropped from \$149 to \$99\./);
  });
  it("puts the line and the escaped name in the email", () => {
    const { html, text } = priceDropEmail({ name: "Sienna", toCents: 9900, line: "Hey <b>", flyerUrl: "https://x/f", listingUrl: "https://x/m", appUrl: "https://x", signature: EMPTY_SIGNATURE, unsubscribeUrl: "https://x/u" });
    expect(html).toContain("Hey &lt;b&gt;");
    expect(html).toContain("See Sienna at $99");
    expect(text).toContain("Unsubscribe: https://x/u");
  });
});

describe("pickPriceAudience", () => {
  const person = (id: string, p: Partial<CrmPerson> = {}): CrmPerson => ({
    id,
    email: `${id}@x.com`,
    plan: "free",
    isAdmin: false,
    createdAt: new Date(NOW - 60 * DAY).toISOString(),
    lastSignIn: null,
    characters: 0,
    firstCharacter: null,
    bought: false,
    lastBrowse: null,
    tokens: 0,
    proUntil: null,
    lastSpendAt: null,
    openCheckoutAt: null,
    openCheckoutWhat: null,
    unsubscribed: false,
    dropsOff: false,
    tipsOff: false,
    ...p,
  });
  const people = [person("a"), person("b"), person("c", { unsubscribed: true }), person("d", { dropsOff: true }), person("e")];
  const viewers: ListingViewer[] = [
    { userId: "a", views: 2, lastDay: "2026-12-20", liked: false },
    { userId: "b", views: 0, lastDay: null, liked: true },
    { userId: "c", views: 1, lastDay: "2026-12-19", liked: false },
    { userId: "d", views: 1, lastDay: "2026-12-19", liked: true },
  ];
  const ids = (l: CrmPerson[]) => l.map((p) => p.id);
  it("sends to viewers by default, never to people who opted out", () => {
    expect(parsePriceAudience({}).viewed).toBe("viewed");
    expect(ids(pickPriceAudience(people, { ...DEFAULT_AUDIENCE, viewed: "viewed" }, viewers, NOW))).toEqual(["a"]);
    expect(ids(pickPriceAudience(people, { ...DEFAULT_AUDIENCE, viewed: "viewed_or_liked" }, viewers, NOW))).toEqual(["a", "b"]);
    expect(ids(pickPriceAudience(people, { ...DEFAULT_AUDIENCE, viewed: "anyone" }, viewers, NOW))).toEqual(["a", "b", "e"]);
  });
  it("ranks hearts first, then most views", () => {
    expect(rankViewers(viewers).map((v) => v.userId)).toEqual(["d", "b", "a", "c"]);
  });
});
