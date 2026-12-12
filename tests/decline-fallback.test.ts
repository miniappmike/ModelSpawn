import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: {} }));

import { ModelDeclinedError } from "@/lib/ai/refusal";
import * as textClient from "@/lib/ai/text-client";

describe("withDeclineFallback", () => {

  it("retries the same model once after a decline before giving up", async () => {
    const primary = { client: {} as never, model: "m1" };
    const work = vi.fn().mockRejectedValueOnce(new ModelDeclinedError()).mockResolvedValueOnce("ok");
    await expect(textClient.withDeclineFallback({} as never, "u", "prompt", primary, "llm", work)).resolves.toBe("ok");
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry other errors", async () => {
    const primary = { client: {} as never, model: "m1" };
    const work = vi.fn().mockRejectedValue(new Error("network"));
    await expect(textClient.withDeclineFallback({} as never, "u", "prompt", primary, "llm", work)).rejects.toThrow("network");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
