// Regenerated images are labelled "Regenerate x1", "x2", "x3"…, counted from the image first regenerated: each new one
// from it (or from one of its regenerations) takes the next number. Kept for the visit; a label read back after a
// reload carries its own number, so the count goes on from there.
export const regenRoot = new Map<string, string>();
const regenCount = new Map<string, number>();
export function regenLabel(generationId: string, title?: string): { label: string; root: string } {
  const root = regenRoot.get(generationId) ?? generationId;
  const fromTitle = Number(/^Regenerate x(\d+)$/.exec(title?.trim() ?? "")?.[1] ?? 0) || (title?.match(/\(again\)/g)?.length ?? 0);
  const n = Math.max(regenCount.get(root) ?? 0, fromTitle) + 1;
  regenCount.set(root, n);
  return { label: `Regenerate x${n}`, root };
}
