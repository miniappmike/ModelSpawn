import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/pending-generations", () => ({ waitOrWake: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) }));
// The page's visibility, without a browser.
(globalThis as { document?: unknown }).document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

const { awaitOrRecover } = await import("@/lib/recoverable");

describe("awaitOrRecover", () => {
  it("rejects at once when Stop aborts, even while the call hangs", async () => {
    const stop = new AbortController();
    const wait = awaitOrRecover(new Promise<string>(() => {}), async () => null, { signal: stop.signal });
    stop.abort();
    await expect(wait).rejects.toMatchObject({ name: "AbortError" });
  });

  it("gives up soon after the server closed the call with no answer, instead of the whole wait", async () => {
    vi.useFakeTimers();
    const wait = awaitOrRecover(Promise.reject(new Error("closed")), async () => null, { everyMs: 1000, timeoutMs: 600_000, afterFailMs: 3000 });
    const caught = wait.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await caught).toBe("closed");
    vi.useRealTimers();
  });

  it("doesn't wait on a History check that never answers", async () => {
    vi.useFakeTimers();
    const wait = awaitOrRecover(Promise.reject(new Error("closed")), () => new Promise<string | null>(() => {}), { everyMs: 1000, timeoutMs: 5000, recoverMs: 1000 });
    const caught = wait.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await caught).toBe("closed");
    vi.useRealTimers();
  });
});
