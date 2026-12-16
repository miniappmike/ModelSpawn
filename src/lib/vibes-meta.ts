// Browser-safe facts about a Vibes shoot (the prompt itself stays on the server, in src/lib/ai/prompts/vibes.ts).

/** Shots in one Vibes shoot plan. */
export const VIBE_SHOTS = 10;
/** How long the optional direction may be. */
export const MAX_VIBE_NOTE = 600;
/** Every shot is a portrait, like her reference photos. */
export const VIBE_ASPECT_RATIO = "3:4" as const;

/** Opens the Vibes shoot pop-up on a character page (the reference photos tile and the header strip both send it). */
export const OPEN_VIBES_EVENT = "modelspawn:open-vibes";
export function openVibes() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_VIBES_EVENT));
}
