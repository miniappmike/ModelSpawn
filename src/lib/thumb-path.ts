/**
 * Where a finished image's small grid copy is stored, beside it: `u1/g1.png` -> `u1/g1.thumb.webp`
 * (see src/lib/generation-links.ts). Migration 0047 lets the owner read it under the same rules as the image.
 */
export function thumbPathFor(outputPath: string): string {
  return `${outputPath.replace(/\.[^./]+$/, "")}.thumb.webp`;
}
