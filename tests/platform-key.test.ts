import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const alertAdmins = vi.fn(async () => {});
vi.mock("@/lib/payments/alerts", () => ({ alertAdmins }));

const { onPlatformKey, PLATFORM_KEY_MESSAGE } = await import("@/lib/ai/platform-key");
const { ProviderError } = await import("@/lib/ai/providers/text");

const failing = (e: unknown) => ({ id: "spicyapi", complete: async () => { throw e; } });

describe("onPlatformKey", () => {
  it("turns a refused model into the site's message and alerts the admins once", async () => {
    const backend = onPlatformKey(failing(new ProviderError("spicyapi", 403, "This key isn't allowed to use the model")), "deepseek/v4.1-flash/chat");
    await expect(backend.complete({ text: "x", apiKey: "k" })).rejects.toThrow(PLATFORM_KEY_MESSAGE);
    await expect(backend.complete({ text: "x", apiKey: "k" })).rejects.toThrow(PLATFORM_KEY_MESSAGE);
    expect(alertAdmins).toHaveBeenCalledTimes(1);
    expect(String((alertAdmins.mock.calls[0] as unknown[])[0])).toContain("deepseek/v4.1-flash/chat");
  });

  it("leaves other failures alone", async () => {
    const limited = new ProviderError("spicyapi", 429, "rate limited");
    await expect(onPlatformKey(failing(limited), "m").complete({ text: "x", apiKey: "k" })).rejects.toBe(limited);
  });
});
