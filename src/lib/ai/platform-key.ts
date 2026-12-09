import "server-only";
import { ProviderError } from "./providers/text";
import type { TextBackend } from "./providers/types";
import { alertAdmins } from "@/lib/payments/alerts";

// Failures that mean the platform key or its model is set up wrong (rejected key, no credit, model not allowed or
// not found). They aren't the person's doing and will repeat for everyone until an admin fixes the setup.
const SETUP_FAILURES = new Set([401, 402, 403, 404]);
const ALERT_EVERY_MS = 10 * 60_000;
let lastAlert = 0;

export const PLATFORM_KEY_MESSAGE = "The site's AI isn't working right now. The team has been alerted. Please try again a little later.";

/** The message a person sees instead, and an admin alert (at most one per server every 10 minutes) with the real error. */
export async function platformKeyFailure(e: unknown, model: string): Promise<unknown> {
  if (!(e instanceof ProviderError) || !SETUP_FAILURES.has(e.status)) return e;
  console.error(`[ai] platform key failed · ${model} · ${e.status} · ${e.message}`);
  if (Date.now() - lastAlert > ALERT_EVERY_MS) {
    lastAlert = Date.now();
    await alertAdmins(`⚠️ Platform AI key failed (${e.status}) on model ${model}. Free users can't use AI until this is fixed.\n${e.message}`);
  }
  return new ProviderError(e.provider, e.status, PLATFORM_KEY_MESSAGE, e.reason);
}

/** Wraps a backend that runs on the platform key so its setup failures read as the site's problem, not the person's key. */
export function onPlatformKey(backend: TextBackend, model: string): TextBackend {
  return {
    id: backend.id,
    imageMaxEdge: backend.imageMaxEdge,
    complete: async (args) => {
      try {
        return await backend.complete(args);
      } catch (e) {
        throw await platformKeyFailure(e, model);
      }
    },
  };
}
