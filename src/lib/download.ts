import { freshDownloadUrl } from "@/lib/fresh-url";

/**
 * Saves an image to the device without leaving the page. A plain link to the file opens it as a full page in some
 * browsers (and in the Create Model wizard that loses the person's progress), so the file is fetched and saved from
 * here. Storage links are signed again at the moment of the click: links signed when the page loaded run out after an
 * hour, and then return an error page instead of the picture.
 *
 * Returns false when the file couldn't be had (deleted, or no longer theirs to read). Only when the browser won't let
 * this page read the file at all does the link open in a new tab (never in this one), as a download link.
 */
export async function saveImage(url: string, name = "modelspawn-image"): Promise<boolean> {
  const target = await freshDownloadUrl(url);
  let res: Response;
  try {
    res = await fetch(target);
  } catch {
    window.open(target, "_blank", "noopener");
    return true;
  }
  if (!res.ok) return false;
  try {
    const blob = await res.blob();
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href, download: `${name}.${ext}` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return true;
  } catch {
    return false;
  }
}
