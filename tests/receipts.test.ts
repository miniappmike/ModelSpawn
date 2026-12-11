import { describe, expect, it } from "vitest";
import { bonusOf, mergeActivity, methodLabel, orderCode, tokenReason, unseenReceipts, type ActivityItem, type Receipt } from "@/lib/receipts";

const receipt = (id: string, paidAt: string): Receipt => ({ id, kind: "pack", credits: 525, bonus: 25, amountCents: 2500, amountStars: 1500, provider: "base", paidAt });
const tok = (id: string, at: string): ActivityItem => ({ kind: "tokens", id, at, change: -4, reason: "image:inject", refunded: false });

describe("receipts", () => {
  it("counts the bonus in packs and Pro's first month", () => {
    expect(bonusOf("pack", 200, 1000, false)).toBe(0);
    expect(bonusOf("pack", 525, 2500, false)).toBe(25);
    expect(bonusOf("pack", 2300, 10000, false)).toBe(300);
    expect(bonusOf("pro", 220, 999, true)).toBe(20);
    expect(bonusOf("pro", 200, 999, false)).toBe(0);
    expect(bonusOf("persona", 0, 14900, false)).toBe(0);
  });

  it("names how it was paid", () => {
    expect(methodLabel("base")).toBe("USDC on Base");
    expect(methodLabel("telegram", 1500)).toBe("1,500 Stars · Telegram");
    expect(methodLabel("nowpayments")).toBe("Crypto");
  });

  it("makes a short order number", () => {
    expect(orderCode("1a2b3c4d-0000-4000-8000-000000000000")).toBe("MS-1A2B3C4D");
  });

  it("shows only receipts not seen yet, newest first", () => {
    const list = [receipt("a", "2026-12-11T08:00:00Z"), receipt("b", "2026-12-11T09:00:00Z"), receipt("c", "2026-12-11T07:00:00Z")];
    expect(unseenReceipts(list, ["b"]).map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("merges the feed newest first and says when there is more", () => {
    const r = mergeActivity([[tok("s:1", "2026-12-11T01:00:00Z"), tok("s:2", "2026-12-11T03:00:00Z")], [tok("a:1", "2026-12-11T02:00:00Z")]], 2);
    expect(r.items.map((i) => i.id)).toEqual(["s:2", "a:1"]);
    expect(r.hasMore).toBe(true);
  });

  it("labels token changes", () => {
    expect(tokenReason("lot:signup")).toBe("Welcome tokens");
    expect(tokenReason("lot:admin:Contest prize")).toBe("Contest prize");
    expect(tokenReason("lot:admin")).toBe("Added by ModelSpawn");
    expect(tokenReason("admin: oops")).toBe("Removed by ModelSpawn");
    expect(tokenReason("image:inject")).toBe("Image · Inject");
    expect(tokenReason("prompt")).toBe("Prompt writing");
  });
});
