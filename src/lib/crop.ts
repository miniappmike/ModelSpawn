/**
 * Photo crop maths, shared by the cropper and its tests.
 *
 * The cropper shows a frame of `fw` x `fh` px. The image is scaled to cover the frame at zoom 1
 * (`coverScale`), times `zoom`, and its centre sits `x`,`y` px away from the frame's centre.
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** Longest side of a saved profile photo. Larger than any place it is shown, at 2x. */
export const OUTPUT_MAX = 1024;
/** Longest side of a saved reference photo: these go to the AI models, so keep detail. */
export const REFERENCE_OUTPUT_MAX = 2048;

export interface CropView {
  zoom: number;
  x: number;
  y: number;
}

export interface Frame {
  fw: number;
  fh: number;
}

export function coverScale(w: number, h: number, f: Frame) {
  return Math.max(f.fw / w, f.fh / h);
}

export function clampZoom(z: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/** Keeps the image covering the whole frame: no empty edge can be dragged into view. */
export function clampView(v: CropView, w: number, h: number, f: Frame): CropView {
  const zoom = clampZoom(v.zoom);
  const k = coverScale(w, h, f) * zoom;
  const maxX = Math.max(0, (w * k - f.fw) / 2);
  const maxY = Math.max(0, (h * k - f.fh) / 2);
  return { zoom, x: Math.min(maxX, Math.max(-maxX, v.x)), y: Math.min(maxY, Math.max(-maxY, v.y)) };
}

/**
 * Zooms to `zoom` while keeping the image point under (`px`,`py`) where it is. The point is in px
 * from the frame's centre (a pinch's midpoint, or the mouse for the wheel).
 */
export function zoomAround(v: CropView, zoom: number, px: number, py: number, w: number, h: number, f: Frame): CropView {
  const z = clampZoom(zoom);
  const r = z / v.zoom;
  return clampView({ zoom: z, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, w, h, f);
}

/** The part of the source image that the frame shows, in the source's own pixels. */
export function cropRect(v: CropView, w: number, h: number, f: Frame) {
  const k = coverScale(w, h, f) * v.zoom;
  // Rounding can push a pixel past the edge: keep it inside the image.
  const sw = Math.min(f.fw / k, w);
  const sh = Math.min(f.fh / k, h);
  const sx = w / 2 - (f.fw / 2 + v.x) / k;
  const sy = h / 2 - (f.fh / 2 + v.y) / k;
  return { sx: Math.min(Math.max(0, sx), w - sw), sy: Math.min(Math.max(0, sy), h - sh), sw, sh };
}

/** Saved size: the crop's own pixels, longest side capped at `max`, so a small photo isn't blown up. */
export function outputSize(sw: number, sh: number, max = OUTPUT_MAX) {
  const s = Math.min(1, max / Math.max(sw, sh));
  return { width: Math.max(1, Math.round(sw * s)), height: Math.max(1, Math.round(sh * s)) };
}

/** The largest frame of `aspect` (width / height) that fits in `maxW` x `maxH`. */
export function fitFrame(aspect: number, maxW: number, maxH: number): Frame {
  const fw = Math.min(maxW, maxH * aspect);
  return { fw, fh: fw / aspect };
}
