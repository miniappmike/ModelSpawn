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

describe("failsafe text model (platform key)", () => {
  it("gives the main model one more try, then the failsafe does the job", async () => {
    const main = { run: vi.fn().mockRejectedValue(new ModelDeclinedError()) };
    const failsafe = { run: vi.fn().mockResolvedValue("from failsafe") };
    await expect(textClient.withFailsafe(main, failsafe).run({ prompt: "p" })).resolves.toBe("from failsafe");
    expect(main.run).toHaveBeenCalledTimes(2);
    expect(failsafe.run).toHaveBeenCalledTimes(1);
  });

  it("never asks the failsafe when the main model answers or fails for another reason", async () => {
    const failsafe = { run: vi.fn() };
    await expect(textClient.withFailsafe({ run: vi.fn().mockResolvedValue("ok") }, failsafe).run({ prompt: "p" })).resolves.toBe("ok");
    await expect(textClient.withFailsafe({ run: vi.fn().mockRejectedValue(new Error("network")) }, failsafe).run({ prompt: "p" })).rejects.toThrow("network");
    expect(failsafe.run).not.toHaveBeenCalled();
  });

  it("the failsafe's own refusal is the error", async () => {
    const main = { run: vi.fn().mockRejectedValue(new ModelDeclinedError()) };
    const failsafe = { run: vi.fn().mockRejectedValue(new ModelDeclinedError()) };
    await expect(textClient.withFailsafe(main, failsafe).run({ prompt: "p" })).rejects.toBeInstanceOf(ModelDeclinedError);
  });

  it("withDeclineFallback doesn't retry again when the client already handled the decline", async () => {
    const work = vi.fn().mockRejectedValue(new ModelDeclinedError());
    await expect(textClient.withDeclineFallback({} as never, "u", "prompt", { client: {} as never, model: "m1", handlesDecline: true }, "llm", work)).rejects.toBeInstanceOf(ModelDeclinedError);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
