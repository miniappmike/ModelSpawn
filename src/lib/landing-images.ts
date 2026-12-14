/**
 * The pictures in the landing page's collage, one list per column, left to right.
 *
 * Every tile is a placeholder until it has a `src`. To put a real picture in: save it in `public/landing/` and set
 * `src` to its path, e.g. `{ src: "/landing/beach.webp", alt: "Ava on a beach at sunset", ratio: "3/4" }`.
 * `ratio` is the tile's shape (width/height); pictures are cropped to fill it.
 */
export interface LandingImage {
  src?: string;
  /** What the picture shows, for screen readers. Also the note on the empty tile. */
  alt: string;
  ratio: "1/1" | "3/4" | "4/5" | "2/3";
}

export const HERO_COLUMNS: LandingImage[][] = [
  [
    { src: "/landing/beach-robe.webp", alt: "Walking on a beach in a navy paisley robe", ratio: "3/4" },
    { src: "/landing/garden.webp", alt: "In a garden at night", ratio: "3/4" },
  ],
  [
    { src: "/landing/horse.webp", alt: "Hugging a horse at sunset", ratio: "1/1" },
    { src: "/landing/red-bounce-house.webp", alt: "In a red bounce house in sunglasses and a green crop top", ratio: "2/3" },
  ],
  [
    { src: "/landing/dinner.webp", alt: "At dinner in a lilac dress", ratio: "2/3" },
    { src: "/landing/locker.webp", alt: "Gym mirror selfie in a lilac crop top", ratio: "1/1" },
  ],
  [
    { src: "/landing/graffiti.webp", alt: "Sitting in front of a graffiti wall in a leopard top", ratio: "2/3" },
    { src: "/landing/moroccan-arches.webp", alt: "Under lantern-lit arches in a brown cut-out dress", ratio: "2/3" },
  ],
  [
    { src: "/landing/hotel.webp", alt: "Selfie in a hotel lobby, wearing a visor", ratio: "4/5" },
    { src: "/landing/sofa-rug.webp", alt: "Sitting on a rug by a grey sofa in a lilac floral dress", ratio: "1/1" },
    { src: "/landing/stadium.webp", alt: "At a football stadium", ratio: "4/5" },
  ],
  [
    { src: "/landing/brick-wall.webp", alt: "Against a brick wall in an off-shoulder top", ratio: "2/3" },
    { src: "/landing/striped-sweater.webp", alt: "In a striped off-shoulder sweater and choker", ratio: "2/3" },
    { src: "/landing/clothing-store.webp", alt: "Shopping in a clothing store in a brown slip dress", ratio: "1/1" },
  ],
];
