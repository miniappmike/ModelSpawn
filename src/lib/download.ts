import { freshDownloadUrl } from "@/lib/fresh-url";

/**
 * Saves images to the device without leaving the page. A plain link to the file opens it as a full page in some
 * browsers (and in the Create Model wizard that loses the person's progress), so the file is fetched and saved from
 * here. Storage links are signed again at the moment of the click: links signed when the page loaded run out after an
 * hour, and then return an error page instead of the picture.
 *
 * On phones the file goes to the phone's own share sheet, which has "Save Image" (iPhone) or "Save to Photos" /
 * Gallery (Android), so it lands in Photos. A download link on iPhone only asks "View or Download" and then opens the
 * picture in place of the page. Where the share sheet can't take files, or the tap is too old for the phone to allow
 * it, the file is downloaded as before.
 */

type Got = { file: File } | { failed: true } | { blocked: string };

// Files fetched for a press that hasn't finished yet, so a press that started fetching on touch-down reuses them.
const pending = new Map<string, Promise<Got>>();

function extOf(type: string) {
  return type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
}

async function fetchFile(url: string, name: string): Promise<Got> {
  const target = await freshDownloadUrl(url);
  let res: Response;
  try {
    res = await fetch(target);
  } catch {
    return { blocked: target };
  }
  if (!res.ok) return { failed: true };
  try {
    const blob = await res.blob();
    const type = blob.type || "image/jpeg";
    return { file: new File([blob], `${name}.${extOf(type)}`, { type }) };
  } catch {
    return { failed: true };
  }
}

function getFile(url: string, name: string): Promise<Got> {
  const key = `${url}\n${name}`;
  let p = pending.get(key);
  if (!p && !isPhone()) return fetchFile(url, name);
  if (!p) {
    p = fetchFile(url, name);
    pending.set(key, p);
    // Kept briefly so a second tap (after the phone refused a late share) is instant; links are signed per press.
    void p.finally(() => setTimeout(() => pending.delete(key), 60_000));
  }
  return p;
}

/**
 * Starts fetching the file as soon as a finger touches the button, so the share sheet can open while the tap still
 * counts as one (phones only allow it for a few seconds after the tap).
 */
export function prepareImage(url: string, name = "modelspawn-image") {
  if (isPhone()) void getFile(url, name);
}

function isPhone() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
}

function canShareFiles(files: File[]) {
  if (!isPhone() || typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  try {
    return navigator.canShare?.({ files }) ?? false;
  } catch {
    return false;
  }
}

/** "shared" (or cancelled by them), or "fallback" when the phone wouldn't open the sheet. */
async function shareFiles(files: File[]): Promise<"shared" | "fallback"> {
  try {
    await navigator.share({ files });
    return "shared";
  } catch (e) {
    // They closed the sheet without saving: that's their choice, not a failure.
    if (e instanceof Error && e.name === "AbortError") return "shared";
    return "fallback";
  }
}

function downloadFile(file: File) {
  const href = URL.createObjectURL(file);
  // A new tab if the browser shows it instead of saving (iPhone's "View"), so the page they were on stays.
  const a = Object.assign(document.createElement("a"), { href, download: file.name, target: "_blank", rel: "noopener" });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/**
 * Saves one image. Returns false when the file couldn't be had (deleted, or no longer theirs to read). Only when the
 * browser won't let this page read the file at all does the link open in a new tab (never in this one).
 */
export async function saveImage(url: string, name = "modelspawn-image"): Promise<boolean> {
  return (await saveImages([{ url, name }])) === 0;
}

/**
 * Saves several images; returns how many couldn't be had. On phones they go to one share sheet together ("Save N
 * Images"); elsewhere they download one by one, `gapMs` apart, since browsers bundle or block downloads fired at once.
 */
export async function saveImages(items: { url: string; name?: string }[], gapMs = 500): Promise<number> {
  const phone = isPhone();
  let failed = 0;
  const files: File[] = [];
  for (const [i, it] of items.entries()) {
    if (!phone && i > 0) await new Promise((r) => setTimeout(r, gapMs));
    const got = await getFile(it.url, it.name ?? "modelspawn-image");
    if ("blocked" in got) window.open(got.blocked, "_blank", "noopener");
    else if ("failed" in got) failed++;
    else if (phone) files.push(got.file);
    else downloadFile(got.file);
  }
  if (files.length && canShareFiles(files) && (await shareFiles(files)) === "shared") return failed;
  for (const [i, f] of files.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, gapMs));
    downloadFile(f);
  }
  return failed;
}
