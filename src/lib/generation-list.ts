import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { collectPending, type Actor } from "@/lib/generation";
import { signGenerationLinks } from "@/lib/generation-links";
import { featureLabel } from "@/lib/ledger-types";
import { timeLeft } from "@/lib/retention";
import type { GenerationItem } from "@/lib/history-types";
import { signedUrlMap } from "@/lib/media-urls";

type Row = {
  id: string;
  character_id: string | null;
  kind: string;
  status: string;
  model: string | null;
  prompt: string | null;
  error: string | null;
  output_path: string | null;
  created_at: string;
  expires_at: string | null;
  cost_usd: string | number | null;
  params: { free?: boolean; deleted?: boolean; input_path?: string } | null;
};

/** Where a generation is in its life. A finished image past its 72 hours (or whose file is gone) counts as expired. */
export function generationState(row: Pick<Row, "status" | "output_path" | "expires_at">, now = new Date()): GenerationItem["state"] {
  if (row.status === "failed") return "failed";
  if (row.status === "complete") return row.output_path && row.expires_at && !timeLeft(row.expires_at, now).expired ? "ready" : "expired";
  return "generating";
}

const COLUMNS = "id, character_id, kind, status, model, prompt, error, output_path, created_at, expires_at, cost_usd, params";

// The person's newest images. First finishes any job that completed while they were away, so it shows up as ready.
export async function listGenerations(supabase: SupabaseClient, user: Actor, limit = 50): Promise<GenerationItem[]> {
  await collectPending(supabase, user);
  const { data } = await supabase.from("generations").select(COLUMNS).order("created_at", { ascending: false }).limit(limit);
  // Images the person deleted stay in the table (as a record of the spend) but are never listed.
  const rows = ((data ?? []) as Row[]).filter((r) => r.params?.deleted !== true);

  // Links only for images that are still there, and they stop working when the image does.
  const signed = await signGenerationLinks(supabase, rows.filter((r) => generationState(r) === "ready"));
  const links = new Map<string, { view: string; save: string; thumb: string | null }>();
  for (const r of rows) {
    const l = r.output_path ? signed.get(r.output_path) : undefined;
    if (l && generationState(r) === "ready") links.set(r.id, l);
  }

  // Art to Real: a small preview of the artwork it was made from.
  const inputs = await signedUrlMap(supabase, rows.map((r) => r.params?.input_path ?? null)).catch(() => ({}) as Record<string, string>);

  return rows.map((r) => {
    const state = generationState(r);
    const linked = links.get(r.id);
    const finished = state !== "generating";
    const cost = r.cost_usd === null || r.cost_usd === undefined ? null : Number(r.cost_usd);
    return {
      id: r.id,
      kindLabel: featureLabel(`image:${r.kind}`),
      kind: r.kind,
      model: r.model,
      prompt: r.prompt,
      // A file whose link could not be made is treated as unavailable rather than shown broken.
      state: state === "ready" && !linked ? "expired" : state,
      error: r.error,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      costUsd: finished && cost !== null && Number.isFinite(cost) ? cost : null,
      free: r.params?.free === true,
      previewUrl: linked?.view ?? null,
      thumbUrl: linked?.thumb ?? null,
      downloadUrl: linked?.save ?? null,
      characterId: r.character_id ?? null,
      inputUrl: r.params?.input_path ? (inputs[r.params.input_path] ?? null) : null,
    };
  });
}

/**
 * For each History entry, the newest image made from it that is still viewable. Entries without one are left out, so
 * "Preview generation" only shows when there is something to preview.
 */
export async function latestForHistory(supabase: SupabaseClient, historyIds: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (!historyIds.length) return found;
  const { data, error } = await supabase
    .from("generations")
    .select("id, status, output_path, expires_at, params, created_at")
    .in("params->>history_id", historyIds)
    .order("created_at", { ascending: false });
  if (error) return found;
  for (const r of (data ?? []) as (Pick<Row, "id" | "status" | "output_path" | "expires_at"> & { params: { history_id?: string } | null })[]) {
    const h = r.params?.history_id;
    if (h && !found.has(h) && generationState(r) === "ready") found.set(h, r.id);
  }
  return found;
}

/** Links to view and save one image, or null when it isn't there any more. */
export async function generationPreview(supabase: SupabaseClient, id: string): Promise<{ url: string; downloadUrl: string; prompt: string | null; kindLabel: string } | null> {
  const { data: r } = await supabase.from("generations").select("id, kind, status, prompt, output_path, expires_at").eq("id", id).maybeSingle();
  if (!r || generationState(r as Row) !== "ready") return null;
  const linked = (await signGenerationLinks(supabase, [r as Row])).get(r.output_path as string);
  if (!linked) return null;
  return { url: linked.view, downloadUrl: linked.save, prompt: (r.prompt as string | null) ?? null, kindLabel: featureLabel(`image:${r.kind}`) };
}
