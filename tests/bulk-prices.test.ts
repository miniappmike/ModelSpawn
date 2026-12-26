import { describe, expect, it } from "vitest";
import { applyCompareMode, applyPriceMode, readAmount, readCount } from "@/lib/marketplace/bulk-prices";

describe("bulk price math", () => {
  it("reads dollars and percents", () => {
    expect(readAmount("$29.50")).toBe(29.5);
    expect(readAmount("20%")).toBe(20);
    expect(readAmount("1,000")).toBe(1000);
    expect(readAmount("")).toBeNull();
    expect(readAmount("abc")).toBeNull();
  });

  it("changes prices by each mode", () => {
    expect(applyPriceMode(4999, "set", 99)).toBe(9900);
    expect(applyPriceMode(14900, "down_pct", 20)).toBe(11920);
    expect(applyPriceMode(10000, "up_pct", 15)).toBe(11500);
    expect(applyPriceMode(10000, "up_usd", 5.5)).toBe(10550);
    expect(applyPriceMode(10000, "down_usd", 10)).toBe(9000);
  });

  it("ends in .99 by going down, and leaves .99 prices alone", () => {
    expect(applyPriceMode(11920, "end99", null)).toBe(11899);
    expect(applyPriceMode(14900, "end99", null)).toBe(14899);
    expect(applyPriceMode(4999, "end99", null)).toBe(4999);
  });

  it("refuses results outside $0.50 to $100,000 and missing amounts", () => {
    expect(applyPriceMode(100, "down_usd", 5)).toBeNull();
    expect(applyPriceMode(5000, "down_pct", 100)).toBeNull();
    expect(applyPriceMode(50, "end99", null)).toBeNull();
    expect(applyPriceMode(5000, "set", null)).toBeNull();
    expect(applyPriceMode(5000, "set", 200000)).toBeNull();
  });

  it("changes compare prices, starting from the $197 default when she has none", () => {
    expect(applyCompareMode(null, 9900, "set", 249)).toBe(24900);
    expect(applyCompareMode(null, 9900, "up_pct", 10)).toBe(21670);
    expect(applyCompareMode(20000, 9900, "down_pct", 10)).toBe(18000);
    expect(applyCompareMode(20000, 9900, "above_price", 100)).toBe(19800);
    expect(applyCompareMode(20000, 9900, "default", null)).toBeNull();
    expect(applyCompareMode(20000, 9900, "set", null)).toBeUndefined();
  });

  it("reads views and likes as whole numbers", () => {
    expect(readCount("1,240")).toBe(1240);
    expect(readCount("0")).toBe(0);
    expect(readCount("1.5")).toBeNull();
    expect(readCount("-3")).toBeNull();
    expect(readCount("")).toBeNull();
    expect(readCount("999999999")).toBeNull();
  });
});
