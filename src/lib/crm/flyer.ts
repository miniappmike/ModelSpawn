// The New Drop flyer's layout, shared by the live preview in Admin (HTML) and the picture sent in the email
// (src/app/api/email/flyer). Sizes are in flyer pixels: 600 wide, 900 tall. The pink column, "NEW DROP", the waves,
// the logo and the 1/1 badge are pictures in public/email; her photo, name and price are drawn on top.

export const FLYER = { width: 600, height: 900 } as const;
export const PHOTO = { left: 96, top: 150, width: 504, height: 600, cornerRadius: 140 } as const;
/** The badge picture is 130 flyer pixels square (the 82px badge plus room for its shadow). */
export const BADGE = { left: 472, top: 632, size: 130 } as const;

export interface Frame {
  /** The point of the photo kept in view, from 0 (left/top) to 1 (right/bottom). */
  x: number;
  y: number;
  /** 1 fills the frame; up to 3 zooms in. */
  zoom: number;
}
export const DEFAULT_FRAME: Frame = { x: 0.5, y: 0.3, zoom: 1 };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function parseFrame(v: unknown): Frame {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (k: keyof Frame, lo: number, hi: number) =>
    typeof o[k] === "number" && Number.isFinite(o[k]) ? clamp(o[k] as number, lo, hi) : DEFAULT_FRAME[k];
  return { x: num("x", 0, 1), y: num("y", 0, 1), zoom: num("zoom", 1, 3) };
}

/**
 * Where the photo sits in the frame: like CSS object-fit: cover with object-position x% y%, then zoomed around that
 * point. Returns the part of the source photo that shows (sx, sy, sw, sh in source pixels).
 */
export function cropFor(imgW: number, imgH: number, f: Frame, boxW: number = PHOTO.width, boxH: number = PHOTO.height) {
  const s = Math.max(boxW / imgW, boxH / imgH) * f.zoom;
  const left = (boxW - imgW * s) * f.x;
  const top = (boxH - imgH * s) * f.y;
  const sw = Math.min(imgW, boxW / s);
  const sh = Math.min(imgH, boxH / s);
  return { sx: clamp(-left / s, 0, imgW - sw), sy: clamp(-top / s, 0, imgH - sh), sw, sh };
}

/** Moves the frame by a drag of dx, dy flyer pixels. */
export function dragFrame(f: Frame, dx: number, dy: number, imgW: number, imgH: number): Frame {
  const s = Math.max(PHOTO.width / imgW, PHOTO.height / imgH) * f.zoom;
  const spareX = imgW * s - PHOTO.width;
  const spareY = imgH * s - PHOTO.height;
  return {
    ...f,
    x: spareX > 0.5 ? clamp(f.x - dx / spareX, 0, 1) : f.x,
    y: spareY > 0.5 ? clamp(f.y - dy / spareY, 0, 1) : f.y,
  };
}

/** The script name shrinks for long names so it never runs off the flyer. */
export const nameSize = (name: string) => Math.round(clamp(400 / (Math.max(1, name.length) * 0.46), 44, 84));

/** $149, $1,250, $49.50 */
export function priceLabel(cents: number): string {
  const d = cents / 100;
  return `$${d.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(d) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * The Price Drop version: "PRICE DROP" runs up the pink column (over "NEW DROP" in the base picture), a "-34%" tag sits
 * on the photo's top-left corner and the old price is crossed out above the new one.
 */
export const DROP_COLUMN = { width: 130, color: "#ff2d7a", fontSize: 92, bottom: 26 } as const;
export const DROP_TAG = { left: 118, top: 170, fontSize: 30 } as const;
