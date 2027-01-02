import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ plan: "admin", asked: [] as string[], replies: {} as Record<string, () => string> }));
vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { SPICY_API_KEY: "site" } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => ({ get: () => null }) }));
vi.mock("@/lib/entitlements", () => ({ entitlements: { planOf: async () => h.plan } }));
vi.mock("@/lib/daily-limits", () => ({ canUseOwnKeys: async () => h.plan !== "free" }));
vi.mock("@/lib/app-config", () => ({ getAppConfig: async () => ({ serverModel: "main/model/chat", serverFailsafeModel: "spare/model/chat", serverPrice: null }) }));
vi.mock("@/lib/keys", () => ({ resolveApiKey: async () => ({ key: "own", source: "byok" }) }));
vi.mock("@/lib/key-store", () => ({ keyResolverDeps: {} }));
vi.mock("@/lib/ledger", () => ({ recordTextCall: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));
vi.mock("@/lib/ai/providers/text", async (real) => ({
  ...(await real<object>()),
  getTextBackend: (_p: string, model: string) => ({
    id: "spicyapi",
    complete: async ({ apiKey }: { apiKey: string }) => {
      h.asked.push(`${model} (${apiKey})`);
      return { text: h.replies[model]() };
    },
  }),
}));

import { ProviderError } from "@/lib/ai/providers/text";
import { getUserTextClient } from "@/lib/ai/text-client";

const own = (roles: object) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { prefs: { roles } } }) }) }) }) }) as never;
const vision = { provider: "custom", baseUrl: "https://api.spicyapi.ai/v1", model: "main/model/chat" };
const turnedDown = () => {
  throw new ProviderError("spicyapi", 400, "spicyapi error (400). Provider message: The selected model declined this content; the charge has been refunded");
};

describe("the failsafe model on an admin's own key", () => {
  beforeEach(() => {
    h.plan = "admin";
    h.asked = [];
    h.replies = { "main/model/chat": turnedDown, "spare/model/chat": () => "done" };
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("is asked after the main model is declined twice, by the provider or in words", async () => {
    for (const no of [turnedDown, () => "I can't help with this request."]) {
      h.asked = [];
      h.replies["main/model/chat"] = no;
      const { client } = await getUserTextClient(own({ vision }), "u", "vision", "prompt");
      await expect(client.run({ prompt: "p" })).resolves.toBe("done");
      expect(h.asked).toEqual(["main/model/chat (own)", "main/model/chat (own)", "spare/model/chat (own)"]);
    }
  });

  it("is not asked for another failure", async () => {
    h.replies["main/model/chat"] = () => {
      throw new ProviderError("spicyapi", 500, "down");
    };
    const { client } = await getUserTextClient(own({ vision }), "u", "vision", "prompt");
    await expect(client.run({ prompt: "p" })).rejects.toThrow("down");
    expect(h.asked).toHaveLength(1);
  });

  it("is only for admins without a second model of their own; on the site's key everyone has it", async () => {
    expect((await getUserTextClient(own({ vision, llm: { keyFrom: "vision", model: "their/other/chat" } }), "u", "vision", "prompt")).failsafe).toBeNull();
    h.plan = "pro";
    expect((await getUserTextClient(own({ vision }), "u", "vision", "prompt")).failsafe).toBeNull();
    h.plan = "free";
    expect((await getUserTextClient(own({ vision }), "u", "vision", "prompt")).failsafe?.model).toBe("spare/model/chat");
  });
});
