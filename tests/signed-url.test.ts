import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  signed: [] as { bucket: string; path: string; download?: boolean }[],
  refuse: new Set<string>(),
}));
vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co" } }));
vi.mock("@/lib/supabase/server", () => ({
  createUserClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.user } }) },
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, _s: number, o?: { download?: boolean }) => {
          h.signed.push({ bucket, path, download: o?.download });
          return h.refuse.has(path) ? { data: null, error: new Error("no") } : { data: { signedUrl: `https://proj.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=new&download=` } };
        },
        createSignedUrls: async (paths: string[]) => {
          paths.forEach((path) => h.signed.push({ bucket, path }));
          return { data: paths.map((path) => (h.refuse.has(path) ? { path, signedUrl: "", error: "no" } : { path, signedUrl: `https://proj.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=new`, error: null })) };
        },
      }),
    },
  }),
}));

import { parseSignedUrl, signedUrlSecondsLeft } from "@/lib/signed-url";
import { freshSignedUrls } from "@/app/(app)/signed-url-actions";

const jwt = (exp: number) => `x.${btoa(JSON.stringify({ exp })).replace(/=+$/, "")}.y`;
const pinned = "https://proj.supabase.co/storage/v1/object/sign/character-media/u1/pinned/c1/a%20b.jpg?token=old";

beforeEach(() => {
  h.user = { id: "u1" };
  h.signed = [];
  h.refuse = new Set();
});

describe("parseSignedUrl", () => {
  it("reads the bucket and path of a signed storage link", () => {
    expect(parseSignedUrl(pinned)).toEqual({ host: "proj.supabase.co", bucket: "character-media", path: "u1/pinned/c1/a b.jpg" });
  });
  it("ignores other addresses and odd paths", () => {
    expect(parseSignedUrl("https://cdn.test/a.png")).toBeNull();
    expect(parseSignedUrl("https://proj.supabase.co/storage/v1/object/public/b/a.png")).toBeNull();
    expect(parseSignedUrl("https://proj.supabase.co/storage/v1/object/sign/b/a.png")).toBeNull();
    expect(parseSignedUrl("https://proj.supabase.co/storage/v1/object/sign/b/u1%2F..%2Fx.png?token=t")).toBeNull();
    expect(parseSignedUrl("not a url")).toBeNull();
  });
});

describe("signedUrlSecondsLeft", () => {
  it("reads the expiry from the token", () => {
    const now = 1_700_000_000_000;
    expect(signedUrlSecondsLeft(`https://proj.supabase.co/storage/v1/object/sign/b/u1/a.png?token=${jwt(now / 1000 + 90)}`, now)).toBe(90);
    expect(signedUrlSecondsLeft(`https://proj.supabase.co/storage/v1/object/sign/b/u1/a.png?token=${jwt(now / 1000 - 5)}`, now)).toBe(-5);
    expect(signedUrlSecondsLeft(pinned)).toBeNull();
  });
});

describe("freshSignedUrls", () => {
  it("signs this project's links again with the person's own session", async () => {
    const out = await freshSignedUrls([pinned, "https://other.supabase.co/storage/v1/object/sign/b/u1/a.png?token=t", "https://cdn.test/a.png"]);
    expect(out[0]).toContain("/character-media/u1/pinned/c1/a b.jpg?token=new");
    expect(out.slice(1)).toEqual([null, null]);
    expect(h.signed).toEqual([{ bucket: "character-media", path: "u1/pinned/c1/a b.jpg" }]);
  });
  it("signs downloads as downloads", async () => {
    const [u] = await freshSignedUrls([pinned], true);
    expect(u).toContain("download=");
    expect(h.signed[0].download).toBe(true);
  });
  it("returns null for files storage won't sign for them, and for anyone signed out", async () => {
    h.refuse.add("u1/pinned/c1/a b.jpg");
    expect(await freshSignedUrls([pinned])).toEqual([null]);
    expect(await freshSignedUrls([pinned], true)).toEqual([null]);
    h.user = null;
    expect(await freshSignedUrls([pinned])).toEqual([null]);
  });
});

describe("saveImage", () => {
  it("downloads from a link signed at the click, and never opens an error page", async () => {
    vi.resetModules();
    vi.doMock("@/app/(app)/signed-url-actions", () => ({ freshSignedUrls: async (u: string[]) => u.map(() => "https://proj.supabase.co/storage/v1/object/sign/b/u1/a.png?token=fresh&download=") }));
    const fetched: string[] = [];
    let ok = true;
    vi.stubGlobal("fetch", vi.fn(async (u: string) => (fetched.push(u), ok ? new Response(new Blob(["x"], { type: "image/png" })) : new Response("{}", { status: 400 }))));
    const open = vi.fn();
    const click = vi.fn();
    vi.stubGlobal("window", { open });
    vi.stubGlobal("document", { createElement: () => ({ click, remove: () => {} }), body: { appendChild: () => {} } });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    const { saveImage } = await import("@/lib/download");
    expect(await saveImage(pinned)).toBe(true);
    expect(fetched[0]).toContain("token=fresh");
    expect(click).toHaveBeenCalled();
    ok = false;
    expect(await saveImage(pinned)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
