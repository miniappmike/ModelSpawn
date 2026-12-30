import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DealTag } from "@/components/marketplace/deal-tag";
import { StatCards } from "@/components/marketplace/stat-cards";

describe("marketplace compact components", () => {
  it("renders the compact deal and an accessible, initially closed source disclosure", () => {
    const html = renderToStaticMarkup(createElement(DealTag, { priceCents: 4999 }));
    expect(html).toContain("-37%");
    expect(html).toContain("vs. select models");
    expect(html).toContain('aria-expanded="false"');
    const controlled = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controlled).toBeTruthy();
    expect(html).toContain(`id="${controlled}" hidden=""`);
    expect(html).toContain("$49.99 vs. $79.00");
    expect(html).toContain("December 30, 2026");
    expect(html).toContain("https://famebase.co/pricing");
    expect(html).toContain("not a market average");
  });

  it("renders no public badge at an insufficient discount", () => {
    expect(renderToStaticMarkup(createElement(DealTag, { priceCents: 7506 }))).toBe("");
  });

  it("retains all four stats and captions in a compact small-screen grid", () => {
    const html = renderToStaticMarkup(createElement(StatCards, {
      stats: [
        { label: "Rank", value: 1, prefix: "#", caption: "by views + likes" },
        { label: "Views", value: 12000, caption: "times her page was opened" },
        { label: "Likes", value: 50 },
        { label: "Listed", value: 2, unit: "days ago" },
      ],
    }));
    expect(html).toContain("grid-cols-4");
    expect(html.match(/<li class=/g)).toHaveLength(4);
    expect(html.match(/h-\[76px\]/g)).toHaveLength(4);
    expect(html).toContain("sm:h-52");
    expect(html).toContain("by views + likes");
    expect(html).toContain("times her page was opened");
    expect(html).toContain("days ago");
  });
});
