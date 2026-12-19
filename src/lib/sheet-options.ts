export const SHEET_DIRECTION_MAX = 500;
// Browser-safe choices for the reference sheet maker (artifact A13b). The prompt text stays on the server.

export const SHEET_ASPECT_RATIO = { face: "3:2", body: "16:9" } as const;
/** Body photos that can go into the face and body sheet. */
export const MAX_BODY_PHOTOS = 3;

/** The two standard looks, chosen with a toggle before the body sheet is made. */
export const SHEET_LOOKS = [
  { id: "covered", label: "Covered", hint: "White crop tube top and very short shorts" },
  { id: "bikini", label: "Bikini", hint: "Black bikini" },
] as const;
