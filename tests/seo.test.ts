import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NOT_IN_SITEMAP, PRIVATE_PATHS, PUBLIC_PAGES, isCanonicalHost, robotsFor } from "@/lib/seo";

const APP = path.resolve(__dirname, "../src/app/(app)");

/** Top-level folders of the signed-in app that hold a page somewhere inside. */
function appSections(): string[] {
  const hasPage = (dir: string): boolean =>
    fs.readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? hasPage(path.join(dir, e.name)) : e.name === "page.tsx"));
  return fs
    .readdirSync(APP, { withFileTypes: true })
    .filter((e) => e.isDirectory() && hasPage(path.join(APP, e.name)))
    .map((e) => `/${e.name}`);
}

const ROOT = path.resolve(__dirname, "../src/app");

/** Every fixed public page's address: page.tsx files outside the signed-in app, (groups) dropped, [dynamic] ones skipped. */
function publicPages(): string[] {
  const out: string[] = [];
  const walk = (dir: string, route: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name === "(app)" || e.name === "api" || e.name.startsWith("[") || e.name.startsWith("_") || e.name.startsWith("@")) continue;
        walk(path.join(dir, e.name), e.name.startsWith("(") ? route : `${route}/${e.name}`);
      } else if (e.name === "page.tsx") out.push(route || "/");
    }
  };
  walk(ROOT, "");
  return out;
}

describe("sitemap", () => {
  it("lists every public page (add new ones to PUBLIC_PAGES in src/lib/seo.ts)", () => {
    const listed = new Set([...PUBLIC_PAGES.map((p) => p.path), ...NOT_IN_SITEMAP]);
    for (const page of publicPages()) expect(listed.has(page), `${page} is not in PUBLIC_PAGES`).toBe(true);
  });

  it("lists no page that doesn't exist", () => {
    const pages = new Set(publicPages());
    for (const p of PUBLIC_PAGES) expect(pages.has(p.path), `${p.path} has no page.tsx`).toBe(true);
  });
});

describe("robots", () => {
  it("keeps every signed-in section out of search", () => {
    for (const s of appSections()) expect(PRIVATE_PATHS, `${s} is missing from PRIVATE_PATHS in src/lib/seo.ts`).toContain(s);
  });

  it("never blocks a page we list in the sitemap", () => {
    for (const p of PUBLIC_PAGES) {
      const blocked = PRIVATE_PATHS.filter((d) => !d.includes("*")).some((d) => p.path.startsWith(d));
      expect(blocked, p.path).toBe(false);
    }
  });

  it("invites crawlers on modelspawn.com and points them to the sitemap", () => {
    const r = robotsFor("modelspawn.com");
    expect(r.sitemap).toBe("https://modelspawn.com/sitemap.xml");
    expect(r.rules).toMatchObject({ userAgent: "*", allow: "/" });
  });

  it.each(["injektai.vercel.app", "modelspawn-git-branch-x.vercel.app", "localhost:3000", null])("asks %s not to be crawled", (host) => {
    const r = robotsFor(host);
    expect(r.rules).toEqual({ userAgent: "*", disallow: "/" });
    expect(r.sitemap).toBeUndefined();
  });

  it("recognises the real host with www, case or a port", () => {
    expect(isCanonicalHost("www.modelspawn.com")).toBe(true);
    expect(isCanonicalHost("ModelSpawn.com:443")).toBe(true);
    expect(isCanonicalHost("modelspawn.com.evil.io")).toBe(false);
  });
});
