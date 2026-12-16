// Browser-safe choices for the reference sheet maker (artifact A13b). The prompt text stays on the server.

export const SHEET_ASPECT_RATIO = { face: "3:2", body: "1:1" } as const;
/** Body photos that can go into the face and body sheet. */
export const MAX_BODY_PHOTOS = 3;

/** The two standard looks, chosen with a toggle before the body sheet is made. */
export const SHEET_LOOKS = [
  { id: "covered", label: "Covered", hint: "White crop tube top and very short shorts, fitted tight" },
  { id: "bikini", label: "Bikini", hint: "Black bikini" },
] as const;
export const GLUTE_SIZES = [
  { id: "match", label: "As in the photos" },
  { id: "smaller", label: "Smaller" },
  { id: "ssmaller", label: "Slightly smaller" },
  { id: "slarger", label: "Slightly larger" },
  { id: "larger", label: "Larger" },
  { id: "xlarger", label: "Much larger" },
  { id: "xxlarger", label: "Extreme" },
] as const;
export const GLUTE_SHAPES = [
  { id: "match", label: "As in the photos" },
  { id: "round", label: "Round" },
  { id: "heart", label: "Heart" },
  { id: "lifted", label: "Lifted" },
  { id: "athletic", label: "Athletic" },
  { id: "soft", label: "Soft" },
] as const;
export const CUPS = ["match", "A", "B", "C", "D", "DD", "E", "F", "G", "H", "I", "J"] as const;

/** Tattoos her photos don't show, added by hand on the body sheet step (each may bring a close-up photo). */
export const MAX_SHEET_TATTOOS = 6;
export const TATTOO_PLACES = [
  { label: "Head and neck", options: [{ value: "neck-side", label: "Side of neck" }, { value: "nape", label: "Back of neck" }, { value: "throat", label: "Throat" }, { value: "behind-ear", label: "Behind the ear" }] },
  { label: "Arms and hands", options: [{ value: "shoulder", label: "Shoulder" }, { value: "upper-arm", label: "Upper arm" }, { value: "forearm-in", label: "Inner forearm" }, { value: "forearm-out", label: "Outer forearm" }, { value: "wrist", label: "Inner wrist" }, { value: "hand", label: "Back of the hand" }, { value: "fingers", label: "Fingers" }] },
  { label: "Torso", options: [{ value: "collarbone", label: "Collarbone" }, { value: "sternum", label: "Between the breasts" }, { value: "under-bust", label: "Under the bust" }, { value: "ribs", label: "Ribs" }, { value: "stomach", label: "Stomach" }, { value: "hip", label: "Hip" }, { value: "shoulder-blade", label: "Shoulder blade" }, { value: "upper-back", label: "Upper back" }, { value: "spine", label: "Along the spine" }, { value: "lower-back", label: "Lower back" }] },
  { label: "Legs and feet", options: [{ value: "thigh-front", label: "Front of thigh" }, { value: "thigh-side", label: "Outer thigh" }, { value: "thigh-back", label: "Back of thigh" }, { value: "calf", label: "Calf" }, { value: "shin", label: "Shin" }, { value: "ankle", label: "Ankle" }, { value: "foot", label: "Top of the foot" }] },
] as const;
const PLACE_LIST: readonly { value: string; label: string }[] = TATTOO_PLACES.flatMap((g): readonly { value: string; label: string }[] => g.options);
export const TATTOO_PLACE_IDS: readonly string[] = PLACE_LIST.map((o) => o.value);
export const tattooPlaceLabel = (id: string) => PLACE_LIST.find((o) => o.value === id)?.label ?? id;
/** Spots on the middle of her body, where left or right doesn't apply. */
export const CENTRE_PLACES: readonly string[] = ["nape", "throat", "sternum", "stomach", "upper-back", "spine", "lower-back"];
export const TATTOO_SIDES = [{ id: "left", label: "Left" }, { id: "middle", label: "Middle" }, { id: "right", label: "Right" }] as const;
export const TATTOO_SIZES = [{ id: "tiny", label: "Tiny" }, { id: "small", label: "Small" }, { id: "medium", label: "Medium" }, { id: "large", label: "Large" }] as const;
export const TATTOO_INKS = [{ id: "black", label: "Black" }, { id: "grey", label: "Grey wash" }, { id: "color", label: "Color" }] as const;
export interface SheetTattoo {
  place: string;
  side?: "left" | "middle" | "right";
  design: string;
  size?: "tiny" | "small" | "medium" | "large";
  ink?: "black" | "grey" | "color";
  /** A close-up photo of it comes with the request, after her body photos, in the order of the list. */
  photo?: boolean;
}
