import { describe, expect, it } from "vitest";
import { bodyToBlocks, fieldsIn, fillFields, firstNameFromEmail, safeHref } from "@/lib/crm/merge";
import { readUnsubscribeToken, unsubscribeToken } from "@/lib/crm/unsubscribe-token";
import { DEFAULT_AUDIENCE, mergeDataFor, newFollowups, parseAudience, pickAudience, ruleReason, type CrmPerson } from "@/lib/crm/people";
import { cleanSignatureHtml, dropEmail, dropSubject, EMPTY_SIGNATURE, followupEmail, parseSignature } from "@/lib/crm/email-html";
import { cropFor, dragFrame, nameSize, parseFrame, priceLabel } from "@/lib/crm/flyer";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 13, 12);
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
let n = 0;
function person(p: Partial<CrmPerson> = {}): CrmPerson {
  n++;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    email: `user${n}@x.com`,
    plan: "free",
    isAdmin: false,
    createdAt: iso(60 * DAY),
    lastSignIn: iso(DAY),
    characters: 1,
    firstCharacter: "Nova",
    bought: false,
    lastBrowse: null,
    tokens: 10,
    proUntil: null,
    lastSpendAt: null,
    openCheckoutAt: null,
    openCheckoutWhat: null,
    unsubscribed: false,
    ...p,
  };
}

describe("template fields", () => {
  it("guesses a first name from the email, or says 'there'", () => {
    expect(firstNameFromEmail("jordan.lee92@x.com")).toBe("Jordan");
    expect(firstNameFromEmail("x1@x.com")).toBe("there");
    expect(firstNameFromEmail(null)).toBe("there");
  });

  it("fills known fields with fallbacks and leaves unknown ones", () => {
    expect(fillFields("Hi {{first_name}}, {{ tokens }} left, {{nope}}", { first_name: "Ana" })).toBe("Hi Ana, 0 left, {{nope}}");
    expect(fieldsIn("{{plan}} {{plan}} {{email}}")).toEqual(["plan", "email"]);
  });

  it("fills a person's details", () => {
    const d = mergeDataFor(person({ email: "mia@x.com", plan: "pro", tokens: 42, proUntil: "2027-01-04T00:00:00Z" }));
    expect(d).toMatchObject({ first_name: "Mia", plan: "Pro", tokens: "42", character: "Nova", renew_date: "January 4" });
  });

  it("turns [[Label|/path]] lines into buttons, only to safe links", () => {
    const b = bodyToBlocks("Hey\n\n[[Get tokens|/tokens]]\n[[Bad|javascript:alert(1)]]", "https://modelspawn.com");
    expect(b).toContainEqual({ type: "button", label: "Get tokens", href: "https://modelspawn.com/tokens" });
    expect(b.some((x) => x.type === "button" && x.href.startsWith("javascript"))).toBe(false);
    expect(safeHref("//evil.com", "https://modelspawn.com")).toBeNull();
  });
});

describe("unsubscribe link", () => {
  it("round-trips and can't be edited to someone else", () => {
    const id = "11111111-2222-4333-8444-555555555555";
    const tok = unsubscribeToken(id, "secret");
    expect(readUnsubscribeToken(tok, "secret")).toBe(id);
    expect(readUnsubscribeToken(tok, "other")).toBeNull();
    const forged = `${Buffer.from("11111111-2222-4333-8444-666666666666").toString("base64url")}.${tok.split(".")[1]}`;
    expect(readUnsubscribeToken(forged, "secret")).toBeNull();
    expect(readUnsubscribeToken("garbage", "secret")).toBeNull();
  });
});

describe("blast audience", () => {
  it("always leaves out unsubscribed people, admins, people who turned drops off and people with no email", () => {
    const ok = person();
    const list = [ok, person({ unsubscribed: true }), person({ isAdmin: true }), person({ dropsOff: true }), person({ email: null })];
    expect(pickAudience(list, DEFAULT_AUDIENCE, NOW)).toEqual([ok]);
  });

  it("filters by plan, joined, activity and characters", () => {
    const fresh = person({ createdAt: iso(3 * DAY), characters: 0 });
    const pro = person({ plan: "pro", createdAt: iso(20 * DAY) });
    const away = person({ lastSignIn: iso(10 * DAY), bought: true });
    const all = [fresh, pro, away];
    const pick = (a: object) => pickAudience(all, parseAudience(a), NOW).map((p) => p.id);
    expect(pick({ plan: "pro" })).toEqual([pro.id]);
    expect(pick({ plan: "bought" })).toEqual([away.id]);
    expect(pick({ joined: "7d" })).toEqual([fresh.id]);
    expect(pick({ joined: "30d" }).sort()).toEqual([fresh.id, pro.id].sort());
    expect(pick({ activity: "away7d" })).toEqual([away.id]);
    expect(pick({ characters: "none" })).toEqual([fresh.id]);
    expect(pick({ characters: "some", joined: "30d" })).toEqual([pro.id]);
  });

  it("'last month' is the previous calendar month", () => {
    const nov = person({ createdAt: new Date(Date.UTC(2026, 10, 15)).toISOString() });
    const dec = person({ createdAt: new Date(Date.UTC(2026, 11, 2)).toISOString() });
    expect(pickAudience([nov, dec], parseAudience({ joined: "last_month" }), NOW)).toEqual([nov]);
  });

  it("keeps the top 500 newest / recently signed in, and the last 100 to browse", () => {
    const many = Array.from({ length: 620 }, (_, i) => person({ createdAt: iso(i * 60_000), lastSignIn: iso(i * 60_000), lastBrowse: i < 150 ? `2026-12-${String(13 - (i % 10)).padStart(2, "0")}` : null }));
    expect(pickAudience(many, parseAudience({ joined: "newest500" }), NOW)).toHaveLength(500);
    expect(pickAudience(many, parseAudience({ joined: "newest500" }), NOW)[0]).toBe(many[0]);
    expect(pickAudience(many, parseAudience({ activity: "recent500" }), NOW)).toHaveLength(500);
    const browse = pickAudience(many, parseAudience({ activity: "browse100" }), NOW);
    expect(browse).toHaveLength(100);
    expect(browse.every((p) => p.lastBrowse)).toBe(true);
  });

  it("ignores filter values it doesn't know", () => {
    expect(parseAudience({ plan: "vip", joined: 7 })).toEqual(DEFAULT_AUDIENCE);
  });
});

describe("alert rules", () => {
  it("match the right people", () => {
    expect(ruleReason("signup_no_character", person({ characters: 0, createdAt: iso(3 * DAY) }), NOW)).toMatch(/no character/);
    expect(ruleReason("signup_no_character", person({ characters: 0, createdAt: iso(DAY) }), NOW)).toBeNull();
    expect(ruleReason("out_of_tokens", person({ tokens: 0, lastSpendAt: iso(4 * DAY) }), NOW)).toMatch(/4 days/);
    expect(ruleReason("out_of_tokens", person({ tokens: 0, plan: "pro", lastSpendAt: iso(4 * DAY) }), NOW)).toBeNull();
    expect(ruleReason("left_checkout", person({ openCheckoutAt: iso(2 * 3_600_000), openCheckoutWhat: "Pro" }), NOW)).toBe("Left checkout · Pro");
    expect(ruleReason("left_checkout", person({ openCheckoutAt: iso(10 * 60_000) }), NOW)).toBeNull();
    expect(ruleReason("pro_renews", person({ proUntil: new Date(NOW + 2 * DAY).toISOString() }), NOW)).toMatch(/Pro ends/);
    expect(ruleReason("inactive", person({ lastSignIn: iso(20 * DAY) }), NOW)).toBe("Away 20 days");
  });

  it("don't add someone twice within the cooldown, and never unsubscribed people", () => {
    const p = person({ characters: 0, createdAt: iso(3 * DAY) });
    const u = person({ characters: 0, createdAt: iso(3 * DAY), unsubscribed: true });
    const t = person({ characters: 0, createdAt: iso(3 * DAY), tipsOff: true });
    expect(newFollowups([p, u, t], ["signup_no_character"], [], NOW).map((f) => f.user_id)).toEqual([p.id]);
    expect(newFollowups([p], ["signup_no_character"], [{ user_id: p.id, kind: "signup_no_character", created_at: iso(DAY) }], NOW)).toEqual([]);
    expect(newFollowups([p], [], [], NOW)).toEqual([]);
  });
});

describe("email HTML", () => {
  it("strips scripts, handlers and unsafe links from a pasted signature", () => {
    const out = cleanSignatureHtml(`<div onclick="x()">MJ<script>alert(1)</script><a href="javascript:alert(1)">bad</a><a href="https://modelspawn.com" style="color:red;background:url(x)">ok</a><img src="http://x/a.png"><iframe src="https://x"></iframe></div>`);
    expect(out).not.toMatch(/script|onclick|javascript|iframe|http:\/\/x|url\(/i);
    expect(out).toContain('href="https://modelspawn.com"');
  });

  it("puts a tiny Unsubscribe link in every follow-up and drop email", () => {
    const f = followupEmail({ body: "Hey {{first_name}}", appUrl: "https://m.com", signature: EMPTY_SIGNATURE, unsubscribeUrl: "https://m.com/unsubscribe?u=t" });
    expect(f.html).toContain(">Unsubscribe</a>");
    expect(f.text).toContain("Unsubscribe: https://m.com/unsubscribe?u=t");
    const d = dropEmail({ name: "Nova", flyerUrl: "https://m.com/f.png", listingUrl: "https://m.com/marketplace/1", appUrl: "https://m.com", signature: null, unsubscribeUrl: "https://m.com/unsubscribe?u=t" });
    expect(d.html).toContain(">Unsubscribe</a>");
    expect(d.html).toContain("https://m.com/f.png");
  });

  it("escapes what people type", () => {
    const f = followupEmail({ body: "<b>hi</b>", appUrl: "https://m.com", signature: parseSignature({ name: "<i>MJ</i>" }), unsubscribeUrl: null });
    expect(f.html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(f.html).toContain("&lt;i&gt;MJ&lt;/i&gt;");
  });

  it("gives every drop the same subject", () => {
    expect(dropSubject("Nova")).toBe("Meet Nova! - New Drop | ModelSpawn");
  });
});

describe("flyer framing", () => {
  it("fills the frame and keeps the chosen point in view", () => {
    const c = cropFor(1000, 2000, { x: 0.5, y: 0, zoom: 1 }, 500, 600);
    expect(c.sw).toBeCloseTo(1000);
    expect(c.sh).toBeCloseTo(1200);
    expect(c.sy).toBe(0);
    const bottom = cropFor(1000, 2000, { x: 0.5, y: 1, zoom: 1 }, 500, 600);
    expect(bottom.sy).toBeCloseTo(800);
    const zoomed = cropFor(1000, 2000, { x: 0.5, y: 0.5, zoom: 2 }, 500, 600);
    expect(zoomed.sw).toBeCloseTo(500);
    expect(zoomed.sx).toBeCloseTo(250);
  });

  it("drags within the photo and clamps", () => {
    const f = dragFrame({ x: 0.5, y: 0.5, zoom: 1 }, 0, -10_000, 1000, 2000);
    expect(f.y).toBe(1);
    expect(f.x).toBe(0.5);
    expect(parseFrame({ x: 9, zoom: 0 })).toEqual({ x: 1, y: 0.3, zoom: 1 });
  });

  it("formats prices and shrinks long names", () => {
    expect(priceLabel(14900)).toBe("$149");
    expect(priceLabel(4950)).toBe("$49.50");
    expect(priceLabel(125000)).toBe("$1,250");
    expect(nameSize("Nova")).toBe(84);
    expect(nameSize("Anastasia-Marie")).toBeLessThan(84);
  });
});
