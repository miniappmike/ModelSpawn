import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { ImageResponse } from "next/og";
import { getPublicListing, resolveListingKey } from "@/lib/marketplace/public-data";
import { formatPrice } from "@/lib/marketplace/view";

// Her link preview on X, Reddit, Telegram, iMessage, Discord and in search: her cover photo (the same watermarked
// preview shoppers already see), her name, tagline and price, on the site's dark background with the brand pink.

// Served at /marketplace/<slug>/share-image, a fixed address (page.tsx names it in og:image, twitter:image and JSON-LD).

const size = { width: 1200, height: 630 };

const PHOTO_W = 470;
const font = (f: string) => readFile(join(process.cwd(), "src/assets/fonts", f));

async function coverDataUrl(url: string | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const jpg = await sharp(Buffer.from(await res.arrayBuffer()))
      .rotate()
      .resize(PHOTO_W * 2, size.height * 2, { fit: "cover", position: "attention" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpg.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: key } = await params;
  const found = await resolveListingKey(key);
  if (!found) return new Response("Not found", { status: 404 });
  const l = await getPublicListing(found.id);
  const [exo, inter, photo] = await Promise.all([font("exo2-700.ttf"), font("inter-600.ttf"), coverDataUrl(l.images[0]?.url)]);
  const sold = l.state === "sold";
  const nameSize = l.name.length <= 10 ? 96 : l.name.length <= 16 ? 80 : l.name.length <= 24 ? 62 : 48;
  const tagline = l.tagline.length > 90 ? `${l.tagline.slice(0, 88).replace(/\s+\S*$/, "")}…` : l.tagline;

  const png = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#131316", fontFamily: "Inter" }}>
        <div style={{ width: PHOTO_W, height: "100%", display: "flex", position: "relative", background: "#27272d" }}>
          {photo && <img src={photo} width={PHOTO_W} height={size.height} style={{ objectFit: "cover" }} alt="" />}
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 60px", backgroundImage: "radial-gradient(circle at 100% 0%, rgba(232,38,94,0.28), rgba(19,19,22,0) 55%)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 26, color: "#c3c3cc" }}>
            <div style={{ width: 14, height: 14, borderRadius: 99, background: "#e8265e" }} />
            ModelSpawn Marketplace
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ fontFamily: "Exo 2", fontSize: nameSize, lineHeight: 1.02, color: "#fafafc", letterSpacing: -1 }}>{l.name}</div>
            {tagline && <div style={{ fontSize: 30, lineHeight: 1.3, color: "#9a9aa6" }}>{tagline}</div>}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", padding: "14px 30px", borderRadius: 999, background: sold ? "#34343c" : "#e8265e", color: "#fff", fontSize: 34 }}>
              {sold ? "Sold" : formatPrice(l.priceCents)}
            </div>
            <div style={{ fontSize: 26, color: "#9a9aa6" }}>One of one. Sold to a single owner.</div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Exo 2", data: exo, weight: 700, style: "normal" },
        { name: "Inter", data: inter, weight: 600, style: "normal" },
      ],
    },
  );
  const jpg = await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600, s-maxage=3600" } });
}
