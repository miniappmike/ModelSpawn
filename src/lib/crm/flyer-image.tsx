import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { BADGE, DROP_COLUMN, DROP_TAG, cropFor, FLYER, nameSize, PHOTO, priceLabel, type Frame } from "@/lib/crm/flyer";
import { dropPercent } from "@/lib/crm/price-drop";

// Draws the New Drop (or Price Drop) flyer as a PNG for the email, at twice the flyer's size so it's sharp on phones.

const X = 2;
const font = (f: string) => readFile(join(process.cwd(), "src/assets/fonts", f));
const asset = (f: string) => readFile(join(process.cwd(), "public/email", f));
let cache: Promise<{ fonts: { name: string; data: Buffer; weight: 400 | 600 | 800; style: "normal" }[]; base: string; badge: string }> | null = null;

function loadAssets() {
  cache ??= (async () => {
    const [yellowtail, archivo, inter6, inter8, base, badge] = await Promise.all([
      font("yellowtail.ttf"),
      font("archivo-black.ttf"),
      font("inter-600.ttf"),
      font("inter-800.ttf"),
      asset("flyer-base.png"),
      asset("flyer-badge.png"),
    ]);
    return {
      fonts: [
        { name: "Yellowtail", data: yellowtail, weight: 400, style: "normal" },
        { name: "Archivo Black", data: archivo, weight: 400, style: "normal" },
        { name: "Inter", data: inter6, weight: 600, style: "normal" },
        { name: "Inter", data: inter8, weight: 800, style: "normal" },
      ],
      base: `data:image/png;base64,${base.toString("base64")}`,
      badge: `data:image/png;base64,${badge.toString("base64")}`,
    };
  })();
  return cache;
}

/** Crops her photo to the flyer's frame. */
export async function framedPhoto(photo: Buffer, frame: Frame): Promise<string> {
  const img = sharp(photo).rotate();
  const meta = await img.metadata();
  const w = meta.autoOrient?.width ?? meta.width ?? 1;
  const h = meta.autoOrient?.height ?? meta.height ?? 1;
  const c = cropFor(w, h, frame);
  const out = await img
    .extract({ left: Math.round(c.sx), top: Math.round(c.sy), width: Math.max(1, Math.min(w - Math.round(c.sx), Math.round(c.sw))), height: Math.max(1, Math.min(h - Math.round(c.sy), Math.round(c.sh))) })
    .resize(PHOTO.width * X, PHOTO.height * X, { fit: "fill" })
    .jpeg({ quality: 86 })
    .toBuffer();
  return `data:image/jpeg;base64,${out.toString("base64")}`;
}

/** The flyer as a JPEG (a PNG of a photo is several MB; email apps and phones want it small). */
/** With wasCents it is the Price Drop flyer (see DropFlyer, which draws the same thing in the page). */
export async function flyerJpeg(input: { name: string; priceCents: number; photo: string | null; wasCents?: number | null }): Promise<Buffer> {
  const was = input.wasCents ?? null;
  const a = await loadAssets();
  const size = nameSize(input.name);
  const png = new ImageResponse(
    (
      <div style={{ width: FLYER.width * X, height: FLYER.height * X, display: "flex", position: "relative", background: "#1b1b1b" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.base} width={FLYER.width * X} height={FLYER.height * X} style={{ position: "absolute", left: 0, top: 0 }} alt="" />
        {was !== null && (
          <div style={{ position: "absolute", left: 0, top: 0, width: DROP_COLUMN.width * X, height: FLYER.height * X, background: DROP_COLUMN.color, display: "flex", overflow: "hidden" }}>
            <div
              style={{
                position: "absolute",
                left: ((DROP_COLUMN.width - FLYER.height) / 2) * X,
                top: ((FLYER.height - DROP_COLUMN.width) / 2) * X,
                width: FLYER.height * X,
                height: DROP_COLUMN.width * X,
                transform: "rotate(-90deg)",
                display: "flex",
                alignItems: "center",
                paddingLeft: DROP_COLUMN.bottom * X,
                fontFamily: "Archivo Black",
                fontSize: DROP_COLUMN.fontSize * X,
                lineHeight: 1,
                color: "#111",
                whiteSpace: "nowrap",
              }}
            >
              PRICE DROP
            </div>
          </div>
        )}
        <div
          style={{
            position: "absolute",
            left: PHOTO.left * X,
            top: PHOTO.top * X,
            width: PHOTO.width * X,
            height: PHOTO.height * X,
            borderBottomLeftRadius: PHOTO.cornerRadius * X,
            overflow: "hidden",
            display: "flex",
            background: "#2a2a2e",
            boxShadow: `0 ${20 * X}px ${50 * X}px rgba(0,0,0,0.5)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {input.photo && <img src={input.photo} width={PHOTO.width * X} height={PHOTO.height * X} alt="" />}
        </div>
        {was !== null && (
          <div
            style={{
              position: "absolute",
              left: DROP_TAG.left * X,
              top: DROP_TAG.top * X,
              display: "flex",
              fontFamily: "Archivo Black",
              fontSize: DROP_TAG.fontSize * X,
              lineHeight: 1,
              color: "#fff",
              background: DROP_COLUMN.color,
              padding: `${10 * X}px ${14 * X}px`,
              borderRadius: 12 * X,
              boxShadow: `0 ${10 * X}px ${24 * X}px rgba(0,0,0,0.45)`,
            }}
          >
            {`-${dropPercent(was, input.priceCents)}%`}
          </div>
        )}
        <div
          style={{
            position: "absolute",
            left: 160 * X,
            top: (56 + (84 - size) / 2) * X,
            fontFamily: "Yellowtail",
            fontSize: size * X,
            lineHeight: 1,
            color: "#fff",
            transform: "rotate(-7deg)",
            transformOrigin: "left center",
            textShadow: `0 ${4 * X}px ${20 * X}px rgba(0,0,0,0.4)`,
            whiteSpace: "nowrap",
          }}
        >
          {input.name}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.badge} width={BADGE.size * X} height={BADGE.size * X} style={{ position: "absolute", left: BADGE.left * X, top: BADGE.top * X }} alt="" />
        <div style={{ position: "absolute", left: 160 * X, right: 24 * X, top: 780 * X, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {was !== null ? (
              <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 600, fontSize: 12 * X, letterSpacing: 2.4 * X, color: "#9a9a9a" }}>
                PRICE DROPPED
                <span style={{ marginLeft: 6 * X, color: "#bdbdbd", letterSpacing: 0.6 * X, textDecoration: "line-through" }}>{priceLabel(was)}</span>
              </div>
            ) : (
              <div style={{ fontFamily: "Inter", fontWeight: 600, fontSize: 12 * X, letterSpacing: 2.4 * X, color: "#9a9a9a" }}>JUST LISTED</div>
            )}
            <div style={{ fontFamily: "Archivo Black", fontSize: 50 * X, lineHeight: 1, color: "#ff2d7a" }}>{priceLabel(input.priceCents)}</div>
          </div>
          <div style={{ display: "flex", background: "#fff", color: "#111", fontFamily: "Inter", fontWeight: 800, fontSize: 14 * X, padding: `${16 * X}px ${20 * X}px`, borderRadius: 12 * X }}>
            VIEW IN MARKETPLACE →
          </div>
        </div>
      </div>
    ),
    { width: FLYER.width * X, height: FLYER.height * X, fonts: a.fonts },
  );
  return sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
