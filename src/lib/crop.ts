/**
 * Square photo crop maths, shared by the cropper and its tests.
 *
 * The cropper shows a square frame of `frame` px. The image is scaled to cover the frame at zoom 1
 * (`coverScale`), times `zoom`, and its centre sits `x`,`y` px away from the frame's centre.
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** Longest side of the saved crop. Larger than any place her profile photo is shown, at 2x. */
export const OUTPUT_MAX = 1024;

export interface CropView {
  zoom: number;
  x: number;
  y: number;
}

export function coverScale(w: number, h: number, frame: number) {
  return Math.max(frame / w, frame / h);
}

export function clampZoom(z: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Keeps the image covering the whole frame: no empty edge can be dragged into view. */
export function clampView(v: CropView, w: number, h: number, frame: number): CropView {
  const zoom = clampZoom(v.zoom);
  const k = coverScale(w, h, frame) * zoom;
  const maxX = Math.max(0, (w * k - frame) / 2);
  const maxY = Math.max(0, (h * k - frame) / 2);
  return { zoom, x: Math.min(maxX, Math.max(-maxX, v.x)), y: Math.min(maxY, Math.max(-maxY, v.y)) };
}

/**
 * Zooms to `zoom` while keeping the image point under (`px`,`py`) where it is. The point is in px
 * from the frame's centre (a pinch's midpoint, or the mouse for the wheel).
 */
export function zoomAround(v: CropView, zoom: number, px: number, py: number, w: number, h: number, frame: number): CropView {
  const z = clampZoom(zoom);
  const r = z / v.zoom;
  return clampView({ zoom: z, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, w, h, frame);
}

/** The square of the source image that the frame shows, in the source's own pixels. */
export function cropRect(v: CropView, w: number, h: number, frame: number) {
  const k = coverScale(w, h, frame) * v.zoom;
  const size = frame / k;
  const sx = w / 2 - (frame / 2 + v.x) / k;
  const sy = h / 2 - (frame / 2 + v.y) / k;
  // Rounding can push a pixel past the edge: keep it inside the image.
  const clampedSize = Math.min(size, w, h);
  return {
    sx: Math.min(Math.max(0, sx), w - clampedSize),
    sy: Math.min(Math.max(0, sy), h - clampedSize),
    size: clampedSize,
  };
}

/** Saved size: the crop's own pixels, capped at OUTPUT_MAX, so a small photo isn't blown up. */
export function outputSize(cropSize: number) {
  return Math.max(1, Math.min(OUTPUT_MAX, Math.round(cropSize)));
}
