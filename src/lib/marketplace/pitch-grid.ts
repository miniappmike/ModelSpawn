import sharp from "sharp";

/** One image even for vision providers with a single-image limit. Keep the full scene in each tile. */
export async function pitchGrid(photos: Buffer[], maxEdge = 1568): Promise<string> {
  const columns = Math.ceil(Math.sqrt(photos.length));
  const rows = Math.ceil(photos.length / columns);
  const size = Math.min(512, Math.floor(maxEdge / columns));
  const background = "#171717";
  const tiles = await Promise.all(photos.map(async (photo, i) => ({
    input: await sharp(photo).rotate().resize(size, size, { fit: "contain", background }).jpeg().toBuffer(),
    left: (i % columns) * size,
    top: Math.floor(i / columns) * size,
  })));
  const grid = await sharp({ create: { width: columns * size, height: rows * size, channels: 3, background } })
    .composite(tiles).jpeg({ quality: 88 }).toBuffer();
  return "data:image/jpeg;base64," + grid.toString("base64");
}
