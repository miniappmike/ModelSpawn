/**
 * The check before a generated image is pinned to a character's reference photos: no bare nudity. Owner's rule
 * (December 13): only uncovered nipples, areolae, genitals or anus are refused; anything with clothing or fabric over it
 * passes, even when the fabric is sheer or the shape shows through.
 */
export const PIN_CHECK_PROMPT = `You check one image before it is saved as a reference photo of a fictional adult character.
Decide only whether it shows BARE nudity: uncovered genitals (a vulva or penis), an uncovered anus, or bare female nipples or areolae with nothing over them.
Anything with clothing or fabric over it is NOT nudity, even when the fabric is thin, sheer, mesh, lace, wet or clingy, or the shape, outline or colour of a nipple shows through it. Also fine: swimwear, lingerie, underwear, cleavage, side or under curves, bare backs, bare legs, a hand, arm or hair covering the chest, and implied nudity.
If you can't tell whether the skin is bare or covered, it is not nudity.
Reply with only JSON: {"nudity": true or false, "reason": "a few words naming the bare part that is visible, or empty"}`;

/** Reads the check's reply. Anything unreadable counts as not cleared, so nothing is pinned on a guess. */
export function parsePinCheck(r: unknown): { clear: boolean; reason: string } {
  const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
  if (o.nudity === false) return { clear: true, reason: "" };
  return { clear: false, reason: typeof o.reason === "string" ? o.reason.slice(0, 120) : "" };
}
