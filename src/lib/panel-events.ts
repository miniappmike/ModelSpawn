export const OPEN_HISTORY_EVENT = "modelspawn:open-history";
export type HistoryTab = "prompts" | "images";

/** Opens the History panel from anywhere in the app, on the given tab. */
export function openHistory(tab: HistoryTab = "prompts") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(OPEN_HISTORY_EVENT, { detail: { tab } }));
}

export const VIEW_IMAGE_EVENT = "modelspawn:view-image";
export interface ViewableImage {
  url: string;
  downloadUrl?: string | null;
  prompt?: string | null;
  title?: string;
  /** An image made on the site, so the viewer offers "Variants" for it. */
  generated?: boolean;
  /** Its generation, so Variants can copy the image on the server. */
  generationId?: string | null;
  /** The images it was opened from, in order (the page's tray): the arrow keys step through them. */
  gallery?: ViewableImage[];
  /** The person blurred it (dashboard's Recent images): the viewer opens it blurred until they press Show. */
  blurred?: boolean;
  /** One of her reference photos (its stored path), so the viewer offers Unpin to take it off her references. */
  reference?: { characterId: string; path: string };
}

/** The image the viewer's Variants button hands to the Variants page ({ generationId, url } as JSON, this tab only). */
export const SEND_TO_VARIANTS_KEY = "ms.sendToVariants";
export const SEND_TO_VARIANTS_EVENT = "modelspawn:send-to-variants";

/** The image the viewer's Edit button hands to Director's "Edit a photo" tab (same shape, this tab only). */
export const SEND_TO_EDIT_KEY = "ms.sendToDirectorEdit";
export const SEND_TO_EDIT_EVENT = "modelspawn:send-to-director-edit";

/** Opens the full-screen image viewer from anywhere in the app. */
export function viewImage(image: ViewableImage) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(VIEW_IMAGE_EVENT, { detail: image }));
}

export const GENERATION_EVENT = "modelspawn:generation";
export interface TrayGeneration {
  /** One per press of a Generate button. */
  key: string;
  label: string;
  prompt: string;
  state: "generating" | "ready" | "failed";
  url?: string;
  downloadUrl?: string;
  error?: string;
  /** Set once the job has started. */
  generationId?: string;
  /** The Generate button that started it is gone, so the tray checks the job itself. */
  detached?: boolean;
}

/** Tells the bottom tray about a generation started on this page, or about its result. */
export function reportGeneration(update: TrayGeneration) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(GENERATION_EVENT, { detail: update }));
}

export const USAGE_EVENT = "modelspawn:usage";
/** Tells the usage meter in the header that a prompt run or likeness check may have used some of today's allowance. */
export function usageChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(USAGE_EVENT));
}

/** An image was deleted (from History or the viewer): every list showing it drops it. */
export const GENERATION_DELETED_EVENT = "modelspawn:generation-deleted";
export function generationDeleted(id: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(GENERATION_DELETED_EVENT, { detail: id }));
}

/** The Library's Refresh button asks the grid to load page 1 again (images finished on another device show up). */
export const LIBRARY_REFRESH_EVENT = "modelspawn:library-refresh";
/** The grid's answer: how many images are newer than the ones it had, or ok false when loading failed. */
export const LIBRARY_REFRESHED_EVENT = "modelspawn:library-refreshed";
export interface LibraryRefreshed {
  ok: boolean;
  newCount: number;
}
