/** The body sheet's quick tattoo look (see src/lib/sheet-ink-check.ts): the question, and reading the answer. */
export const INK_CHECK_PROMPT = (n: number) =>
  `You are given ${n} image${n > 1 ? "s" : ""}, in order (image 1${n > 1 ? ` to image ${n}` : ""}). For each image, answer whether any tattoo is clearly visible on the person's skin. Only real ink on the skin counts: not prints on clothing, not shadows, freckles or moles. Reply with JSON only: {"tattoos": [true or false for each image, in order]}`;

/** Reads the vision reply: the 1-based numbers of the images with a tattoo. Anything unexpected counts as none. */
export function parseInkReply(reply: unknown, n: number): number[] {
  const list = (reply as { tattoos?: unknown } | null)?.tattoos;
  if (!Array.isArray(list)) return [];
  return list.slice(0, n).flatMap((v, i) => (v === true ? [i + 1] : []));
}
