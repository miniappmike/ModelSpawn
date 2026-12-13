import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { SERVER_VISION_MODEL: "main/model" } }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));

import { appConfigSchema, mergeConfig } from "@/lib/app-config";

describe("failsafe text model setting", () => {
  it("is off unless set", () => {
    expect(mergeConfig({}).serverFailsafeModel).toBeNull();
    expect(mergeConfig({ serverFailsafeModel: null }).serverFailsafeModel).toBeNull();
  });

  it("keeps the saved model, trimmed", () => {
    expect(mergeConfig({ serverFailsafeModel: "  other/model " }).serverFailsafeModel).toBe("other/model");
  });

  it("older saved settings without it still load", () => {
    expect(mergeConfig({ serverModel: "a/b/c" })).toMatchObject({ serverModel: "a/b/c", serverFailsafeModel: null });
  });

  it("rejects a too-short name", () => {
    expect(appConfigSchema.safeParse({ serverFailsafeModel: "x" }).success).toBe(false);
  });
});
