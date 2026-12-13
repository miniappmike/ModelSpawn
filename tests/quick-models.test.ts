import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: { SERVER_VISION_MODEL: "main/model" } }));
vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));

import { modelLabel, pageKey, parseTextCookie, readQuickModels, switchOptions, textModelForRequest } from "@/lib/quick-models";
import { modelChoices } from "@/lib/model-choices";
import { appConfigSchema, mergeConfig } from "@/lib/app-config";

const ownRoles = {
  roles: {
    image: { provider: "spicyapi", model: "bytedance/seedream-5.0-pro/edit" },
    vision: { keyFrom: "image", model: "anthropic/claude-sonnet-5.5/chat" },
  },
  quickModels: {
    image: [{ id: "bytedance/seedream-5.5/edit", on: true }, { id: "google/nano-banana-2.1/edit", on: false }],
    text: [{ id: "zai/glm-5.3-vision/chat", on: true }],
  },
};
const config = { serverImageModel: "bytedance/seedream-5.0-pro/edit", serverImageChoices: ["bytedance/seedream-5.5/edit"] };

describe("quick model lists", () => {
  it("reads saved lists, dropping bad IDs and repeats", () => {
    const q = readQuickModels({ quickModels: { image: [{ id: "a/b", on: true }, { id: "a/b", on: false }, { id: "not an id" }, { id: "c/d" }], text: "nope" } });
    expect(q).toEqual({ image: [{ id: "a/b", on: true }, { id: "c/d", on: true }], text: [] });
    expect(readQuickModels(null)).toEqual({ image: [], text: [] });
  });

  it("puts the default first and leaves out models switched off", () => {
    expect(switchOptions("a/b", [{ id: "c/d", on: true }, { id: "e/f", on: false }, { id: "a/b", on: true }])).toEqual(["a/b", "c/d"]);
    expect(switchOptions("a/b", undefined)).toEqual(["a/b"]);
  });

  it("names models for the buttons", () => {
    expect(modelLabel("bytedance/seedream-5.0-pro/edit")).toBe("Seedream 5.0 Pro");
    expect(modelLabel("anthropic/claude-sonnet-5.5/chat")).toBe("Claude Sonnet 5.5");
    expect(modelLabel("zai/glm-5.3-vision/chat")).toBe("GLM 5.3 Vision");
  });
});

describe("page text model", () => {
  const cookie = encodeURIComponent(JSON.stringify({ "/inject": "zai/glm-5.3-vision/chat", "/variants": "x/y" }));

  it("is the one the request's page picked, when it is on the list", () => {
    expect(pageKey("/inject/abc")).toBe("/inject");
    expect(textModelForRequest(cookie, "https://modelspawn.com/inject?x=1", ["zai/glm-5.3-vision/chat"])).toBe("zai/glm-5.3-vision/chat");
  });

  it("is ignored for other pages, models off the list, or no page", () => {
    expect(textModelForRequest(cookie, "https://modelspawn.com/director", ["zai/glm-5.3-vision/chat"])).toBeNull();
    expect(textModelForRequest(cookie, "https://modelspawn.com/variants", ["zai/glm-5.3-vision/chat"])).toBeNull();
    expect(textModelForRequest(cookie, null, ["zai/glm-5.3-vision/chat"])).toBeNull();
    expect(parseTextCookie("%7Bbroken")).toEqual({});
  });
});

describe("what the model buttons offer", () => {
  it("own keys: their Settings models first, then the ones switched on", () => {
    expect(modelChoices({ prefs: ownRoles, pro: true, hasImageKey: true, generation: true, config })).toEqual({
      image: ["bytedance/seedream-5.0-pro/edit", "bytedance/seedream-5.5/edit"],
      text: ["anthropic/claude-sonnet-5.5/chat", "zai/glm-5.3-vision/chat"],
      imageSource: "own",
    });
  });

  it("tokens: the admin's image models and no text button", () => {
    expect(modelChoices({ prefs: ownRoles, pro: false, hasImageKey: true, generation: true, config })).toEqual({
      image: ["bytedance/seedream-5.0-pro/edit", "bytedance/seedream-5.5/edit"],
      text: [],
      imageSource: "tokens",
    });
  });

  it("no image button when images aren't made on the site", () => {
    expect(modelChoices({ prefs: {}, pro: false, hasImageKey: false, generation: false, config }).image).toEqual([]);
  });
});

describe("admin's image choices", () => {
  it("are empty unless set, and never repeat the default", () => {
    expect(mergeConfig({}).serverImageChoices).toEqual([]);
    expect(mergeConfig({ serverImageModel: "a/b", serverImageChoices: ["a/b", "c/d", "c/d"] }).serverImageChoices).toEqual(["c/d"]);
  });

  it("must be model IDs", () => {
    expect(appConfigSchema.safeParse({ serverImageChoices: ["not a model"] }).success).toBe(false);
  });
});
