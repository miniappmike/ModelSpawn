import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createGuardedClient } from "@/lib/ai/guarded-client";

const root = join(__dirname, "..", "src", "app", "(app)");
const limitOf = (file: string) => Number(/export const maxDuration = (\d+);/.exec(readFileSync(join(root, file), "utf8"))?.[1]);

// Server actions run under the time limit of the page they are called from. On the platform's key one prompt can take
// a minute or more to write and her sheets take two more calls to read, so every page that writes prompts or reads
// sheets gets Inject's 300 seconds (Carousel, Director and the model page timed out at 60 and 120).
describe("time limits of the pages that call the text model", () => {
  it.each(["layout.tsx", "inject/page.tsx", "variants/page.tsx", "director/page.tsx", "characters/[id]/page.tsx", "characters/new/page.tsx", "likeness/page.tsx"])("%s allows 300 seconds", (file) => {
    expect(limitOf(file)).toBe(300);
  });
});

describe("the [ai] log line", () => {
  it("times each call on its own, not from when the client was made", async () => {
    vi.useFakeTimers();
    const backend = {
      id: "test",
      complete: vi.fn(async () => {
        vi.advanceTimersByTime(4000);
        return { text: "ok" };
      }),
    };
    const onUsage = vi.fn();
    const client = createGuardedClient(backend as never, "k", { onUsage });
    vi.advanceTimersByTime(30_000); // time before the call (reading photos, an earlier call) doesn't count
    await client.run({ prompt: "write" });
    await client.run({ prompt: "write again" });
    expect(onUsage.mock.calls.map((c) => c[2])).toEqual([4000, 4000]);
    vi.useRealTimers();
  });
});
