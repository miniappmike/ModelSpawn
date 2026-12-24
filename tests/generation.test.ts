import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  env: { SPICY_API_KEY: "sk-spicy-house" as string | undefined },
  isUnlimited: vi.fn(),
  useAllowance: vi.fn(),
  releaseAllowance: vi.fn(),
  getUserImageConfig: vi.fn(),
  resolveUserImageKey: vi.fn(),
  resolveApiKey: vi.fn(),
  submit: vi.fn(),
  quote: vi.fn(),
  poll: vi.fn(),
  safeFetchBytes: vi.fn(),
  release: vi.fn(async () => {}),
  genState: vi.fn(),
  own: vi.fn(async () => true),
  spend: vi.fn(),
  refund: vi.fn(async (_id?: string) => {}),
  daily: vi.fn(),
  slotRelease: vi.fn(async () => {}),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({ env: h.env }));
vi.mock("@/lib/ratelimit", () => ({ enforceRateLimit: vi.fn(async () => {}) }));
vi.mock("@/lib/ssrf", () => ({ safeFetchBytes: h.safeFetchBytes }));
vi.mock("@/lib/key-store", () => ({ keyResolverDeps: {} }));
vi.mock("@/lib/keys", () => ({ resolveApiKey: h.resolveApiKey }));
vi.mock("@/lib/entitlements", () => ({
  entitlements: { isUnlimited: h.isUnlimited, useAllowance: h.useAllowance, releaseAllowance: h.releaseAllowance },
}));
// No vision model to cut the sheets into a pack here, so sheets are sent whole.
vi.mock("@/lib/ai/text-client", async () => {
  const { ApiKeyRequiredError } = await import("@/lib/errors");
  return { getUserTextClient: async () => { throw new ApiKeyRequiredError("vision"); } };
});
vi.mock("@/lib/generation-access", () => ({ loadGenerationState: h.genState }));
vi.mock("@/lib/daily-limits", () => ({ canUseOwnKeys: h.own, useDaily: h.daily }));
vi.mock("@/lib/credits", () => ({
  NO_SPEND: { id: null, refund: async () => {} },
  spendCredits: h.spend,
  spendHandle: (id: string) => ({ id, refund: () => h.refund(id) }),
}));
vi.mock("@/lib/app-config", () => ({ getAppConfig: async () => ({ serverImageModel: "bytedance/seedream-5.0-pro/edit" }) }));
vi.mock("@/lib/ai/image-setup", () => ({ getUserImageConfig: h.getUserImageConfig, resolveUserImageKey: h.resolveUserImageKey }));
vi.mock("@/lib/ai/providers/registry", () => ({ getImageProvider: () => ({ submit: h.submit, quote: h.quote, poll: h.poll }) }));

type Row = Record<string, any>;
const db = { rows: [] as Row[], ledger: [] as Row[], uploads: [] as { path: string; type?: string }[] };

vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    from: (table: string) => ({
      insert: (r: Row) => {
        if (table === "api_ledger") {
          db.ledger.push(r);
          return { select: () => ({ single: async () => ({ data: { id: db.ledger.length }, error: null }) }) };
        }
        const row = { id: `g${db.rows.length + 1}`, status: "pending", ...r };
        db.rows.push(row);
        return { select: () => ({ single: async () => ({ data: { id: row.id }, error: null }) }) };
      },
      update: (patch: Row) => {
        const q: { id?: string; statuses?: string[] } = {};
        const exec = () => {
          const row = db.rows.find((r) => r.id === q.id);
          if (!row || (q.statuses && !q.statuses.includes(row.status))) return { data: [], error: null };
          Object.assign(row, patch);
          return { data: [{ id: row.id }], error: null };
        };
        const chain: any = {
          eq: (_c: string, id: string) => ((q.id = id), chain),
          in: (_c: string, v: string[]) => ((q.statuses = v), chain),
          select: () => Promise.resolve(exec()),
          then: (res: any, rej: any) => Promise.resolve(exec()).then(res, rej),
        };
        return chain;
      },
    }),
    storage: {
      from: () => ({
        upload: async (path: string, _bytes: unknown, opts: { contentType?: string }) => (db.uploads.push({ path, type: opts.contentType }), { error: null }),
      }),
    },
  }),
}));

import { collectGeneration, parseGenerationRequest, quoteGeneration, regenerateGeneration, startGeneration, STUCK_AFTER_MS, STUCK_ERROR } from "@/lib/generation";
import { ApiKeyRequiredError, LimitReachedError, UserFacingError } from "@/lib/errors";

const U = "3f2b8c1e-4d5a-4e6f-8a7b-9c0d1e2f3a4b";
const C = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const verified = { id: U, email_confirmed_at: "2026-01-01T00:00:00Z" };
const unverified = { id: U, email_confirmed_at: null };

// The signed-in user's client: their character, signed links, and their generation rows.
function userClient(opts: { refs?: string[]; noCharacter?: boolean; bodySheet?: string } = {}) {
  const refs = opts.refs ?? [`${U}/characters/${C}/face.jpg`, `${U}/characters/${C}/ref1.jpg`];
  return {
    from: (table: string) => ({
      select: () => ({
        eq: (_c: string, id: string) => ({
          maybeSingle: async () => (table === "characters" ? (opts.noCharacter ? { data: null } : { data: { face_sheet_path: refs[0] ?? null, body_sheet_path: opts.bodySheet ?? null, reference_paths: refs.slice(1) } }) : { data: db.rows.find((r) => r.id === id) ?? null }),
        }),
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: bucket === "generations" ? `https://signed.test/gen/${path}` : `https://signed.test/${path}` })), error: null }),
        createSignedUrl: async (path: string, _ttl: number, opts?: { download?: boolean }) => ({ data: { signedUrl: `https://signed.test/${path}${opts?.download ? "?dl" : ""}` }, error: null }),
      }),
    },
  } as never;
}

const request = (over: Record<string, unknown> = {}) => ({
  kind: "inject",
  characterId: C,
  extraPaths: [`${U}/targets/t.jpg`],
  prompt: "Replace the person in @image3 with the person in @image1.",
  resolution: "2k",
  aspectRatio: "3:4",
  outputFormat: "jpeg",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.rows.length = db.ledger.length = db.uploads.length = 0;
  h.env.SPICY_API_KEY = "sk-spicy-house";
  h.isUnlimited.mockResolvedValue(false);
  h.useAllowance.mockResolvedValue({ release: h.release });
  h.submit.mockResolvedValue({ jobId: "job_1", estimatedCost: "0.040000" });
  h.quote.mockResolvedValue({ estimatedCost: "0.05" });
  h.safeFetchBytes.mockResolvedValue({ bytes: Buffer.from("png"), contentType: "image/png" });
  // Generation is opt-in: their own Image key, with generation turned on in Settings.
  h.genState.mockResolvedValue({ hasImageKey: true, enabled: true });
  h.getUserImageConfig.mockResolvedValue({ model: "bytedance/seedream-5.0-pro/edit", storedProvider: "spicyapi", keyRole: "image" });
  h.resolveUserImageKey.mockResolvedValue("sk-spicy-theirs");
  // Pro by default (own keys allowed); the credits tests switch it off.
  h.own.mockResolvedValue(true);
  h.spend.mockImplementation(async () => ({ id: "spend_1", refund: h.refund }));
  h.daily.mockResolvedValue({ release: h.slotRelease });
});

describe("parseGenerationRequest", () => {
  it("accepts a good request and rejects bad ones with a plain message", () => {
    expect(parseGenerationRequest(request()).kind).toBe("inject");
    expect(parseGenerationRequest(request({ kind: "reference_sheet" })).kind).toBe("reference_sheet");
    expect(() => parseGenerationRequest(request({ prompt: "   " }))).toThrow(/Write a prompt/);
    expect(() => parseGenerationRequest(request({ prompt: "x".repeat(5001) }))).toThrow(/too long/);
    expect(() => parseGenerationRequest(request({ resolution: "8k" }))).toThrow(UserFacingError);
    expect(() => parseGenerationRequest(request({ kind: "bogus" }))).toThrow(UserFacingError);
    expect(() => parseGenerationRequest(request({ extraPaths: Array(11).fill("a") }))).toThrow(UserFacingError);
    expect(parseGenerationRequest(request({ kind: "likeness_fix" })).kind).toBe("likeness_fix");
    expect(() => parseGenerationRequest(request({ meta: { edit: "x".repeat(601) } }))).toThrow(UserFacingError);
  });
});

describe("one-off image model (the page's model box)", () => {
  it("accepts a model ID, treats an empty one as none, and refuses one that isn't an ID", () => {
    expect(parseGenerationRequest(request({ model: "bytedance/seedream-5.5/edit" })).model).toBe("bytedance/seedream-5.5/edit");
    expect(parseGenerationRequest(request({ model: "" })).model).toBeUndefined();
    expect(() => parseGenerationRequest(request({ model: "not a model" }))).toThrow(/doesn't look right/);
    expect(() => parseGenerationRequest(request({ model: "https://evil.test/x" }))).toThrow(UserFacingError);
  });
  it("sends the page's model instead of the one in Settings, with the same key", async () => {
    await startGeneration(userClient(), verified, request({ model: "bytedance/seedream-5.5/edit" }));
    expect(h.submit.mock.calls[0][0]).toMatchObject({ apiKey: "sk-spicy-theirs", model: "bytedance/seedream-5.5/edit" });
    expect(db.rows[0]).toMatchObject({ model: "bytedance/seedream-5.5/edit" });
  });
});

describe("Regenerate (the image viewer)", () => {
  it("keeps the request on the row and runs it again as a new image, charged like the first, leaving the original", async () => {
    h.own.mockResolvedValue(false); // tokens
    const ref = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
    await startGeneration(userClient(), verified, request({ clientRef: ref, meta: { target: `${U}/targets/t.jpg`, edit: "New pose: sitting" } }));
    const first = db.rows[0];
    expect(first.params.request).toMatchObject({ kind: "inject", characterId: C, resolution: "2k", meta: { target: `${U}/targets/t.jpg` } });
    expect(first.params.request.clientRef).toBeUndefined();
    first.status = "complete";

    const r = await regenerateGeneration(userClient(), verified, first.id);
    expect(r.generationId).toBe("g2");
    expect(db.rows).toHaveLength(2);
    expect(db.rows[0].status).toBe("complete"); // the original is untouched
    expect(db.rows[1].params).toMatchObject({ regenerated_from: "g1", credits: 4, request: first.params.request });
    expect(h.spend).toHaveBeenCalledTimes(2);
    expect(h.spend).toHaveBeenLastCalledWith(U, 4, "image:inject");
    expect(h.submit.mock.calls[1][0].input).toEqual(h.submit.mock.calls[0][0].input);
  });

  it("keeps the exact prompt it sent, and Regenerate sends that prompt again with no text model (Director too)", async () => {
    await startGeneration(userClient(), verified, request());
    expect(db.rows[0].params.sent_prompt).toBe(h.submit.mock.calls[0][0].input.prompt);

    // A Director image: its row keeps the direction, and the prompt the text model wrote is in sent_prompt. Run again,
    // that exact prompt goes (the text model here would fail if it were called), with her two sheets.
    const sent = "@image1 is her face sheet, @image2 her body sheet. She sits on a balcony at sunset.";
    db.rows.push({ id: "dir", user_id: U, status: "complete", prompt: "on a balcony at sunset", params: { request: request({ extraPaths: [], prompt: "on a balcony at sunset", meta: { direct: true } }), sent_prompt: sent } });
    await regenerateGeneration(userClient({ bodySheet: `${U}/characters/${C}/body.jpg` }), verified, "dir");
    const input = h.submit.mock.calls[1][0].input;
    expect(input.prompt).toBe(sent);
    expect(input.imageUrls).toEqual([`https://signed.test/${U}/characters/${C}/face.jpg`, `https://signed.test/${U}/characters/${C}/body.jpg`]);
    expect(db.rows.at(-1)?.params).toMatchObject({ regenerated_from: "dir", sent_prompt: sent });
  });

  it("an older image without a saved prompt runs again with the prompt on its row", async () => {
    db.rows.push({ id: "older", user_id: U, status: "complete", prompt: "The exact old prompt with @image1.", params: { request: request({ kind: "edit", meta: {} }) } });
    await regenerateGeneration(userClient(), verified, "older");
    expect(h.submit.mock.calls[0][0].input.prompt).toBe("The exact old prompt with @image1.");
  });

  it("refuses images made before rows kept their request, and other people's images", async () => {
    db.rows.push({ id: "old", user_id: U, status: "complete", params: { key_source: "server" } });
    await expect(regenerateGeneration(userClient(), verified, "old")).rejects.toThrow(/made before Regenerate/);
    db.rows.push({ id: "theirs", user_id: "someone-else", status: "complete", params: { request: request() } });
    await expect(regenerateGeneration(userClient(), verified, "theirs")).rejects.toThrow(/couldn't be found/);
    expect(h.submit).not.toHaveBeenCalled();
  });
});

describe("startGeneration: opt-in generation", () => {
  it("uses the person's own Image key and model, at the size they chose, with references first and the photo last", async () => {
    const r = await startGeneration(userClient(), verified, request());
    expect(r).toEqual({ generationId: "g1", free: false });
    expect(h.useAllowance).not.toHaveBeenCalled();
    const call = h.submit.mock.calls[0][0];
    expect(call).toMatchObject({ apiKey: "sk-spicy-theirs", model: "bytedance/seedream-5.0-pro/edit" });
    expect(call.input.resolution).toBe("2k");
    expect(call.input.imageUrls).toEqual([
      `https://signed.test/${U}/characters/${C}/face.jpg`,
      `https://signed.test/${U}/characters/${C}/ref1.jpg`,
      `https://signed.test/${U}/targets/t.jpg`,
    ]);
    expect(call.idempotencyKey).toBe("g1"); // the row id, so a retry cannot start a second job
    expect(call.retentionSeconds).toBe(72 * 3600);
    expect(db.rows[0]).toMatchObject({ status: "processing", provider_job_id: "job_1", cost_usd: "0.040000", user_id: U });
    expect(db.rows[0].params).toMatchObject({ key_source: "byok", resolution: "2k", image_count: 3 });
    expect(JSON.stringify(db.rows[0])).not.toContain("sk-spicy");
  });

  it("frames an Inject prompt that carries meta: photo edit with the target last, and saves the prompt it sent", async () => {
    await startGeneration(userClient(), verified, request({ extraPaths: [], prompt: "LONG SCENE", meta: { target: `${U}/targets/t.jpg`, edit: "New pose: sitting" } }));
    const call = h.submit.mock.calls[0][0];
    // No sheet pack and no body sheet here: the face sheet goes whole, then the target.
    expect(call.input.imageUrls).toEqual([`https://signed.test/${U}/characters/${C}/face.jpg`, `https://signed.test/${U}/targets/t.jpg`]);
    expect(call.input.prompt).toMatch(/^Replace the person in @image2 \(target photo\) with /);
    expect(call.input.prompt).toContain("New pose: sitting.");
    expect(db.rows[0].prompt).toBe(call.input.prompt);
    expect(db.rows[0].params).toMatchObject({ photo_edit: true, image_count: 2 });
  });

  it("a likeness fix repaints a generated image: only that image, signed from the generations bucket, with the fixes as plain instructions", async () => {
    const G = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    db.rows.push({ id: G, output_path: `${U}/${G}.png`, status: "complete", expires_at: new Date(Date.now() + 3600_000).toISOString() });
    await startGeneration(userClient(), verified, request({ kind: "likeness_fix", prompt: "", extraPaths: [], meta: { sourceGeneration: G, fixes: ["make her eyes dark brown"] } }));
    const call = h.submit.mock.calls[0][0];
    // Owner's rule (November 19): a likeness fix sends only the image to fix, and the fixes as short sentences.
    expect(call.input.imageUrls).toEqual([`https://signed.test/gen/${U}/${G}.png`]);
    expect(call.input.prompt).toBe("Make her eyes dark brown. Everything else is exactly as in @image1.");
  });

  it("is refused while generation is turned off, and nothing is started or paid for by the platform", async () => {
    h.genState.mockResolvedValue({ hasImageKey: true, enabled: false });
    await expect(startGeneration(userClient(), verified, request())).rejects.toThrow(/Image generation is off/);
    expect(db.rows).toHaveLength(0);
    expect(h.submit).not.toHaveBeenCalled();
  });

  it("without their own Image key (or on the free plan) it runs on the platform's key and costs credits by size", async () => {
    h.own.mockResolvedValue(false); // free plan: a saved key is ignored
    const { generationId } = await startGeneration(userClient(), verified, request({ model: "someone/else/edit" }));
    expect(h.resolveUserImageKey).not.toHaveBeenCalled();
    expect(h.daily).toHaveBeenCalledWith(expect.anything(), U, "images");
    expect(h.spend).toHaveBeenCalledWith(U, 4, "image:inject"); // 2k
    // The platform's key and model; the page's one-off model is for own keys only.
    expect(h.submit.mock.calls[0][0]).toMatchObject({ apiKey: "sk-spicy-house", model: "bytedance/seedream-5.0-pro/edit" });
    expect(db.rows[0].params).toMatchObject({ key_source: "server", credit_spend: "spend_1", credits: 4 });
    expect(generationId).toBe("g1");
    // No dollar quote on credits: the button shows the credits.
    expect(await quoteGeneration(userClient(), verified, request())).toBeNull();

    h.own.mockResolvedValue(true);
    h.getUserImageConfig.mockResolvedValue(null); // Pro without an Image key
    await startGeneration(userClient(), verified, request({ resolution: "1k" }));
    expect(h.spend).toHaveBeenLastCalledWith(U, 2, "image:inject");
  });

  it("with too few credits nothing starts, and today's image is given back", async () => {
    h.own.mockResolvedValue(false);
    const { InsufficientCreditsError } = await import("@/lib/errors");
    h.spend.mockRejectedValueOnce(new InsufficientCreditsError(4, 1));
    await expect(startGeneration(userClient(), verified, request())).rejects.toThrow(InsufficientCreditsError);
    expect(db.rows).toHaveLength(0);
    expect(h.submit).not.toHaveBeenCalled();
    expect(h.slotRelease).toHaveBeenCalled();
  });

  it("gives the credits back when the job can't start, or when it fails", async () => {
    h.own.mockResolvedValue(false);
    h.submit.mockRejectedValueOnce(new Error("provider down"));
    await expect(startGeneration(userClient(), verified, request())).rejects.toThrow(/provider down/);
    expect(h.refund).toHaveBeenCalledTimes(1);
    expect(h.slotRelease).toHaveBeenCalledTimes(1);

    const { generationId } = await startGeneration(userClient(), verified, request());
    h.poll.mockResolvedValue({ status: "failed", error: "declined" });
    await collectGeneration(userClient(), verified, generationId);
    expect(h.refund).toHaveBeenLastCalledWith("spend_1");
    expect(h.refund).toHaveBeenCalledTimes(2);
  });

  it("an own key costs no credits", async () => {
    await startGeneration(userClient(), verified, request());
    expect(h.spend).not.toHaveBeenCalled();
    expect(h.daily).not.toHaveBeenCalled();
    expect(db.rows[0].params.credit_spend).toBeUndefined();
  });
});

describe("startGeneration: inputs", () => {
  it("needs at least one picture and never accepts someone else's files", async () => {
    await expect(startGeneration(userClient({ refs: [] }), verified, request({ extraPaths: [] }))).rejects.toThrow(/at least one image/);
    await expect(startGeneration(userClient(), verified, request({ extraPaths: [`${U}x/a.jpg`] }))).rejects.toThrow(/couldn't be used/);
  });

  describe("reference sheets", () => {
    const sheet = (over: Record<string, unknown> = {}) => request({ kind: "reference_sheet", prompt: "Create a 3x3 character face sheet of the person in @image1", extraPaths: [`${U}/targets/face.jpg`], aspectRatio: "1:1", ...over });

    it("are made only from the pictures given, not from the character's existing references", async () => {
      await startGeneration(userClient(), verified, sheet());
      expect(h.submit.mock.calls[0][0].input.imageUrls).toEqual([`https://signed.test/${U}/targets/face.jpg`]);
      expect(h.submit.mock.calls[0][0].input.aspectRatio).toBe("1:1");
    });

    it("are recorded against the character, so the sheet can be saved to it", async () => {
      await startGeneration(userClient(), verified, sheet());
      expect(db.rows[0]).toMatchObject({ kind: "reference_sheet", character_id: C, user_id: U });
    });

    it("still refuse a character that isn't the person's own", async () => {
      await expect(startGeneration(userClient({ noCharacter: true }), verified, sheet())).rejects.toThrow(/Character not found/);
      expect(db.rows).toHaveLength(0);
      expect(h.submit).not.toHaveBeenCalled();
    });

    it("need a picture to work from", async () => {
      await expect(startGeneration(userClient(), verified, sheet({ extraPaths: [] }))).rejects.toThrow(/at least one image/);
    });

    it("a normal generation still sends the character's references first", async () => {
      await startGeneration(userClient(), verified, request());
      expect(h.submit.mock.calls[0][0].input.imageUrls).toEqual([
        `https://signed.test/${U}/characters/${C}/face.jpg`,
        `https://signed.test/${U}/characters/${C}/ref1.jpg`,
        `https://signed.test/${U}/targets/t.jpg`,
      ]);
    });
  });

  it("carousel and variant images send only the character's sheets, then the photo", async () => {
    for (const kind of ["carousel", "variant"]) {
      h.submit.mockClear();
      await startGeneration(userClient(), verified, request({ kind }));
      // The character has a face sheet and one reference photo; the photo is left out.
      expect(h.submit.mock.calls[0][0].input.imageUrls).toEqual([`https://signed.test/${U}/characters/${C}/face.jpg`, `https://signed.test/${U}/targets/t.jpg`]);
    }
  });

  it("works without a character, using only the pictures given", async () => {
    await startGeneration(userClient(), verified, request({ characterId: null }));
    expect(h.submit.mock.calls[0][0].input.imageUrls).toEqual([`https://signed.test/${U}/targets/t.jpg`]);
  });
});

describe("quoteGeneration", () => {
  it("shows a price on their own key, and refuses while generation is off", async () => {
    expect(await quoteGeneration(userClient(), verified, request())).toEqual({ estimatedCost: "0.05" });
    h.genState.mockResolvedValue({ hasImageKey: true, enabled: false });
    await expect(quoteGeneration(userClient(), verified, request())).rejects.toThrow(/Image generation is off/);
  });
});

describe("collectGeneration", () => {
  async function started() {
    const { generationId } = await startGeneration(userClient(), verified, request());
    return generationId;
  }

  it("reports a job that is still running without storing anything", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "processing" });
    expect(await collectGeneration(userClient(), verified, id)).toEqual({ state: "processing" });
    expect(db.uploads).toHaveLength(0);
  });

  it("polls with the person's own key", async () => {
    h.poll.mockResolvedValue({ status: "processing" });
    await collectGeneration(userClient(), verified, await started());
    expect(h.poll.mock.calls[0][0]).toEqual({ apiKey: "sk-spicy-theirs", jobId: "job_1" });
  });

  it("still polls an older job started on the platform key with that key", async () => {
    db.rows.push({ id: "old", kind: "inject", status: "processing", provider_job_id: "job_old", params: { key_source: "server" } });
    h.poll.mockResolvedValue({ status: "processing" });
    await collectGeneration(userClient(), verified, "old");
    expect(h.poll.mock.calls[0][0]).toEqual({ apiKey: "sk-spicy-house", jobId: "job_old" });
  });

  it("stores a finished image, stamps a 72 hour expiry, records the cost once, and is safe to repeat", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "complete", outputUrl: "https://r2.test/out.png", mime: "image/png", cost: "0.04", settled: true });
    const before = Date.now();
    const result = await collectGeneration(userClient(), verified, id);

    expect(result).toMatchObject({ state: "complete", url: `https://signed.test/${U}/${id}.png`, downloadUrl: `https://signed.test/${U}/${id}.png?dl` });
    expect(db.uploads).toEqual([{ path: `${U}/${id}.png`, type: "image/png" }]);
    const row = db.rows[0];
    expect(row).toMatchObject({ status: "complete", output_path: `${U}/${id}.png`, cost_usd: 0.04 });
    const hours = (new Date(row.expires_at).getTime() - before) / 3_600_000;
    expect(hours).toBeGreaterThan(71.9);
    expect(hours).toBeLessThan(72.1);
    expect(db.ledger).toEqual([
      {
        user_id: U,
        platform: "spicyapi",
        job: "image",
        feature: "image:inject",
        model: "bytedance/seedream-5.0-pro/edit",
        key_source: "byok",
        status: "succeeded",
        input_tokens: null,
        output_tokens: null,
        cost_usd: 0.04,
        cost_known: true,
        cost_source: "provider",
        generation_id: id,
        // The provider's job id, to look up its final charge; this one had already settled.
        provider_task_ids: ["job_1"],
        cost_settled: true,
      },
    ]);

    // Two tabs asking again: nothing is stored or charged twice.
    await collectGeneration(userClient(), verified, id);
    expect(db.ledger).toHaveLength(1);
    expect(h.poll).toHaveBeenCalledTimes(1);
  });

  it("only records the cost for the request that actually finished the job", async () => {
    const id = await started();
    // Another request (a second tab) finishes the job while this one is still waiting on the provider.
    h.poll.mockImplementation(async () => {
      Object.assign(db.rows[0], { status: "complete", output_path: `${U}/${id}.png`, expires_at: new Date(Date.now() + 3_600_000).toISOString() });
      return { status: "complete", outputUrl: "https://r2.test/out.png", mime: "image/png", cost: "0.04" };
    });
    const result = await collectGeneration(userClient(), verified, id);
    expect(result.state).toBe("complete");
    expect(db.ledger).toHaveLength(0); // the other request records it, not this one
  });

  it("records a failure and explains why, once", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "failed", error: "The image model declined this request under its own content policy." });
    expect(await collectGeneration(userClient(), verified, id)).toEqual({ state: "failed", error: "The image model declined this request under its own content policy." });
    expect(db.rows[0]).toMatchObject({ status: "failed" });
    await collectGeneration(userClient(), verified, id);
    expect(h.poll).toHaveBeenCalledTimes(1);
  });

  it("records what a failure cost on their key, and hands nothing back", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "failed", error: "x", cost: "0.04" });
    await collectGeneration(userClient(), verified, id);
    expect(h.releaseAllowance).not.toHaveBeenCalled();
    expect(db.ledger).toHaveLength(1); // a provider may still charge for a refusal, and that is recorded
    expect(db.ledger[0]).toMatchObject({ status: "failed", cost_usd: 0.04, cost_known: true, key_source: "byok" });
  });

  it("puts a failed generation on the ledger even when it cost nothing", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "failed", error: "x", cost: "0", settled: true });
    await collectGeneration(userClient(), verified, id);
    expect(db.ledger).toHaveLength(1);
    expect(db.ledger[0]).toMatchObject({ status: "failed", cost_usd: 0, cost_known: true, cost_source: "provider", generation_id: id });
    expect(db.rows[0].cost_usd).toBe(0);
  });

  it("records a generation whose cost the provider did not report as unpriced, not as free", async () => {
    const id = await started();
    h.poll.mockResolvedValue({ status: "failed", error: "The finished image could not be stored." }); // no cost given
    await collectGeneration(userClient(), verified, id);
    expect(db.ledger[0]).toMatchObject({ status: "failed", cost_usd: 0, cost_known: false, cost_source: null });
    expect(db.rows[0]).not.toHaveProperty("cost_usd", 0);
  });

  it("says so when the generation does not exist", async () => {
    await expect(collectGeneration(userClient(), verified, "nope")).rejects.toThrow(/not found/);
  });

  describe("a job that never finished", () => {
    const old = new Date(Date.now() - STUCK_AFTER_MS - 60_000).toISOString();
    const recent = new Date(Date.now() - 10 * 60_000).toISOString();
    const row = (created_at: string) => ({ id: "stuck", kind: "carousel", status: "processing", provider_job_id: "job_stuck", created_at, params: { key_source: "server", credit_spend: "spend_9" } });

    it("is marked failed once it is hours old, and its tokens go back", async () => {
      db.rows.push(row(old));
      h.poll.mockResolvedValue({ status: "processing" });
      expect(await collectGeneration(userClient(), verified, "stuck")).toEqual({ state: "failed", error: STUCK_ERROR });
      expect(db.rows[0]).toMatchObject({ status: "failed", error: STUCK_ERROR });
      expect(h.refund).toHaveBeenCalledWith("spend_9");
      expect(db.ledger[0]).toMatchObject({ status: "failed" });
    });

    it("is marked failed when the provider can no longer find an old job", async () => {
      db.rows.push(row(old));
      h.poll.mockRejectedValue(new Error("task not found"));
      expect(await collectGeneration(userClient(), verified, "stuck")).toEqual({ state: "failed", error: STUCK_ERROR });
      expect(db.rows[0].status).toBe("failed");
    });

    it("is left alone while it is recent, even when a check fails", async () => {
      db.rows.push(row(recent));
      h.poll.mockResolvedValue({ status: "processing" });
      expect(await collectGeneration(userClient(), verified, "stuck")).toEqual({ state: "processing" });
      h.poll.mockRejectedValue(new Error("network"));
      await expect(collectGeneration(userClient(), verified, "stuck")).rejects.toThrow(/network/);
      expect(db.rows[0].status).toBe("processing");
      expect(h.refund).not.toHaveBeenCalled();
    });
  });
});

describe("the page's image model (Image model button)", () => {
  it("own key: any model", async () => {
    const { withModel } = await import("@/lib/generation");
    expect(withModel({ source: "byok", model: "a/b" }, "x/y").model).toBe("x/y");
  });

  it("tokens: only the models the admin offers", async () => {
    const { withModel } = await import("@/lib/generation");
    const access = { source: "server" as const, model: "a/b", choices: ["a/b", "c/d"] };
    expect(withModel(access, "c/d").model).toBe("c/d");
    expect(withModel(access, undefined).model).toBe("a/b");
    expect(withModel(access, "x/y").model).toBe("a/b");
  });
});
