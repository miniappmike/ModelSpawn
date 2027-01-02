import "server-only";
import { createGuardedClient } from "./guarded-client";
import { getTextBackend } from "./providers/text";
import { onPlatformKey } from "./platform-key";
import { effectiveRole, providerSupports, readRoles, type OwnRoleConfig } from "./roles";
import type { GuardedTextClient } from "./providers/types";
import { resolveApiKey, type KeySource } from "@/lib/keys";
import { adminClient } from "@/lib/supabase/admin";
import { priceFor } from "@/lib/pricing";
import { ModelDeclinedError } from "./refusal";
import { recordTextCall, type TextFeature } from "@/lib/ledger";
import { keyResolverDeps } from "@/lib/key-store";
import { ApiKeyRequiredError } from "@/lib/errors";
import { env } from "@/env";
import { getAppConfig } from "@/lib/app-config";
import { entitlements } from "@/lib/entitlements";
import { canUseOwnKeys } from "@/lib/daily-limits";
import { readQuickModels, switchOptions, TEXT_MODEL_COOKIE, textModelForRequest } from "@/lib/quick-models";
import { cookies, headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Jobs that write (prompts, variants, slides, outfits) skip the model's thinking step, which made a prompt that takes
 * seconds to write take a minute or more. Jobs that judge or read images (likeness, profile, sheet) keep a
 * little thinking.
 */
const SHORT_ANSWER: ReadonlySet<TextFeature> = new Set(["pin", "listing"]);
const WRITING: ReadonlySet<TextFeature> = new Set(["prompt", "variants", "carousel", "outfit", "condense", "test", "ugc"]);

// `feature` says what the call is for, which is how spend is broken down. Returns the guarded client for a role plus the
// image size the provider can take. A role with no setup of its own falls back to the other one, and with neither, to
// the platform's key (SPICY_API_KEY with SERVER_VISION_MODEL). Throws ApiKeyRequiredError only when there's no key at all.
export async function getUserTextClient(supabase: SupabaseClient, userId: string, role: "vision" | "llm", feature: TextFeature, opts: { model?: string } = {}) {
  const { data } = await supabase.from("user_settings").select("prefs").eq("user_id", userId).maybeSingle();
  // Own keys are a Pro feature: on the free plan a saved key is ignored and the platform's key does the job.
  const chosen = (await canUseOwnKeys(userId)) ? effectiveRole(readRoles(data?.prefs), role) : null;
  // No key of their own: the platform's key and model do the job (its daily allowance is checked by the caller).
  if (!chosen && !env.SPICY_API_KEY) throw new ApiKeyRequiredError(role);

  const server = chosen ? null : await getAppConfig();
  // Own key: the page's Text model button can pick another model from their list, for the photo-reading jobs.
  const pageModel = !chosen ? null : opts.model ?? (role === "vision" ? await pageTextModel(data?.prefs) : null);
  const own = chosen && pageModel && pageModel !== chosen.cfg.model ? { ...chosen.cfg, model: pageModel, price: undefined } : chosen?.cfg;
  const cfg = own ?? { provider: "spicyapi", model: server!.serverModel, ...(server!.serverPrice ? { price: server!.serverPrice } : {}) };
  const { key, source } = chosen
    ? await resolveApiKey(keyResolverDeps, userId, cfg.provider, chosen.keyRole)
    : { key: env.SPICY_API_KEY as string, source: "server" as const };
  const made = makeClient(cfg, key, source, userId, role, feature);
  const base = { imageMaxEdge: made.imageMaxEdge, ownKey: !!chosen, model: cfg.model };
  // The admin's failsafe model (Admin → AI models) takes over when the main one declines twice: on the platform's key,
  // and on an admin's own SpicyAPI key when they have no second model of their own to ask.
  const failsafeModel = server ? server.serverFailsafeModel : await ownFailsafe(userId, cfg, feature, effectiveRole(readRoles(data?.prefs), role === "vision" ? "llm" : "vision")?.cfg.model);
  if (!failsafeModel || failsafeModel === cfg.model) return { ...base, client: made.client, failsafe: null, handlesDecline: false };
  const failsafe = makeClient({ provider: cfg.provider, baseUrl: cfg.baseUrl, model: failsafeModel }, key, source, userId, role, feature).client;
  return { ...base, client: withFailsafe(made.client, failsafe), failsafe: { client: failsafe, model: failsafeModel }, handlesDecline: true };
}

/** The failsafe for a person's own key: admins only (it is their setting, and it spends their key), on SpicyAPI. */
async function ownFailsafe(userId: string, cfg: OwnRoleConfig, feature: TextFeature, otherModel: string | undefined): Promise<string | null> {
  // "image" is the job only SpicyAPI keys can do, and the failsafe is a SpicyAPI model.
  if (feature === "test" || !providerSupports(cfg, "image") || (otherModel && otherModel !== cfg.model)) return null;
  if ((await entitlements.planOf(userId)) !== "admin") return null;
  return (await getAppConfig()).serverFailsafeModel;
}

/**
 * The text model the page this request came from picked (its Text model button), when it is on the person's list in
 * Settings. Outside a request (background work) there is no page, so none.
 */
async function pageTextModel(prefs: unknown): Promise<string | null> {
  try {
    const [c, h] = await Promise.all([cookies(), headers()]);
    const allowed = switchOptions(null, readQuickModels(prefs).text);
    return textModelForRequest(c.get(TEXT_MODEL_COOKIE)?.value, h.get("referer"), allowed);
  } catch {
    return null;
  }
}

/** One guarded client for a model and key; every call is written to the ledger as it finishes. */
function makeClient(cfg: OwnRoleConfig, key: string, source: KeySource, userId: string, role: "vision" | "llm", feature: TextFeature) {
  // Short analysis jobs (the pin check, listing text) get a small output cap and no thinking: their answer is a few
  // lines of JSON, so a model that wanders off (or refuses at length) is cut off in seconds, not minutes.
  const short = SHORT_ANSWER.has(feature);
  const raw = getTextBackend(cfg.provider, cfg.model, cfg.baseUrl, WRITING.has(feature) || short ? "none" : "low", short ? 3000 : undefined);
  // On the platform's key, a rejected key or model is the site's problem: say so and alert the admins.
  const backend = source === "server" ? onPlatformKey(raw, cfg.model) : raw;
  const price = priceFor(cfg);
  const client = createGuardedClient(backend, key, {
    onUsage: (usage, taskIds, ms) => {
      // How long this one call took, in the server logs (Vercel → Logs), so slow models are easy to spot. (It used to
      // count from when the client was made, so a second call on the same client showed the time of both.)
      console.info(`[ai] ${feature} · ${cfg.model} · ${((ms ?? 0) / 1000).toFixed(1)}s · ${usage ? `${usage.inputTokens} in / ${usage.outputTokens} out` : "no usage"}`);
      return recordTextCall(adminClient(), { userId, job: role, feature, setup: cfg, keySource: source, usage, price, taskIds, apiKey: key });
    },
  });
  return { client, imageMaxEdge: backend.imageMaxEdge };
}

/**
 * run() with a failsafe: when the main model declines, it gets one more go (its wording changes from run to run), then the
 * failsafe model does the job. complete() is left as it is: it hands back raw text and its callers (Inject) check it and
 * ask the failsafe themselves.
 */
export function withFailsafe(main: GuardedTextClient, failsafe: GuardedTextClient): GuardedTextClient {
  return {
    ...main,
    run: async (task) => {
      try {
        return await main.run(task);
      } catch (e) {
        if (!(e instanceof ModelDeclinedError)) throw e;
      }
      try {
        return await main.run(task);
      } catch (e) {
        if (!(e instanceof ModelDeclinedError)) throw e;
      }
      console.info("[ai] main model declined twice; the failsafe model takes over");
      return failsafe.run(task);
    },
  };
}

/**
 * Runs `work` with the primary client; if the model declines, it gets one more go, then the person's other model (the
 * Vision or Text one, whichever the primary isn't) tries the same work. The other model is skipped when both are the same
 * model. The original refusal is the error when the second model can't help either.
 */
export async function withDeclineFallback<T>(
  supabase: SupabaseClient,
  userId: string,
  feature: TextFeature,
  primary: { client: GuardedTextClient; model: string; handlesDecline?: boolean },
  altRole: "vision" | "llm",
  work: (client: GuardedTextClient) => Promise<T>,
): Promise<T> {
  try {
    return await work(primary.client);
  } catch (e) {
    if (!(e instanceof ModelDeclinedError)) throw e;
    // The platform key's client already retried and asked the failsafe model; the other job is the same model there.
    if (primary.handlesDecline) throw e;
    // A model's wording changes from run to run, so the same model gets one more go before the other one is asked.
    try {
      return await work(primary.client);
    } catch (again) {
      if (!(again instanceof ModelDeclinedError)) throw again;
    }
    let alt: Awaited<ReturnType<typeof getUserTextClient>> | null = null;
    try {
      alt = await getUserTextClient(supabase, userId, altRole, feature);
    } catch {
      throw e;
    }
    if (alt.model === primary.model) throw e;
    try {
      return await work(alt.client);
    } catch (e2) {
      throw e2 instanceof ModelDeclinedError ? e2 : e;
    }
  }
}
