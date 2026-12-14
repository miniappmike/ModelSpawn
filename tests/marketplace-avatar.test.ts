import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";

vi.mock("server-only", () => ({}));
const signed = vi.fn();
const uploaded: { path: string; size: number }[] = [];
const removed: string[][] = [];
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    storage: {
      from: () => ({
        createSignedUrls: signed,
        upload: async (path: string, data: Buffer) => {
          uploaded.push({ path, size: data.length });
          return { error: null };
        },
        remove: async (paths: string[]) => {
          removed.push(paths);
          return { error: null };
        },
      }),
    },
  }),
}));

const { avatarPath, avatarsFor, makeAvatar, saveAvatar, AVATAR_SIZE } = await import("@/lib/marketplace/avatar");

describe("listing profile photo", () => {
  it("lives at a fixed path per source", () => {
    expect(avatarPath("abc", "character")).toBe("abc/avatar-character.jpg");
    expect(avatarPath("abc", "upload")).toBe("abc/avatar-upload.jpg");
  });

  it("signs only the ones that exist, and says where each came from", async () => {
    signed.mockResolvedValueOnce({
      data: [
        { path: "a/avatar-character.jpg", signedUrl: "https://x/a-c", error: null },
        { path: "a/avatar-upload.jpg", signedUrl: null, error: "Either the object does not exist or you do not have access to it" },
        { path: "b/avatar-character.jpg", signedUrl: null, error: "Either the object does not exist or you do not have access to it" },
        { path: "b/avatar-upload.jpg", signedUrl: "https://x/b-u", error: null },
        { path: "c/avatar-character.jpg", signedUrl: null, error: "missing" },
        { path: "c/avatar-upload.jpg", signedUrl: null, error: "missing" },
      ],
    });
    const out = await avatarsFor(["a", "b", "c"]);
    expect(out.get("a")).toEqual({ url: "https://x/a-c", source: "character" });
    expect(out.get("b")).toEqual({ url: "https://x/b-u", source: "upload" });
    expect(out.has("c")).toBe(false);
  });

  it("falls back to nothing when signing fails", async () => {
    signed.mockRejectedValueOnce(new Error("down"));
    expect((await avatarsFor(["a"])).size).toBe(0);
  });

  it("makes a small square JPEG", async () => {
    const wide = await sharp({ create: { width: 900, height: 500, channels: 3, background: "#e8265e" } }).png().toBuffer();
    const out = await sharp(await makeAvatar(wide)).metadata();
    expect([out.format, out.width, out.height]).toEqual(["jpeg", AVATAR_SIZE, AVATAR_SIZE]);
  });

  it("saving one kind removes the other", async () => {
    const img = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#222" } }).jpeg().toBuffer();
    await saveAvatar("L1", "upload", img);
    expect(uploaded.at(-1)?.path).toBe("L1/avatar-upload.jpg");
    expect(removed.at(-1)).toEqual(["L1/avatar-character.jpg"]);
  });
});
