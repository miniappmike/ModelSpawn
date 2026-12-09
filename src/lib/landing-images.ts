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
    { src: "/landing/dinner.webp", alt: "At dinner in a lilac dress", ratio: "2/3" },
    { src: "/landing/street.webp", alt: "On a city street in a puffer jacket", ratio: "2/3" },
  ],
  [
    { src: "/landing/brick-wall.webp", alt: "Against a brick wall in an off-shoulder top", ratio: "2/3" },
    { src: "/landing/sofa.webp", alt: "On a lilac sofa in a bikini", ratio: "2/3" },
  ],
  [
    { src: "/landing/stadium.webp", alt: "At a football stadium", ratio: "2/3" },
    { src: "/landing/pool.webp", alt: "In a pool below the mountains", ratio: "2/3" },
  ],
  [
    { src: "/landing/hotel.webp", alt: "Selfie in a hotel lobby, wearing a visor", ratio: "4/5" },
    { src: "/landing/satin-dress.webp", alt: "In a pink satin dress", ratio: "2/3" },
    { src: "/landing/poolside-selfie.webp", alt: "Poolside selfie in a white bikini", ratio: "2/3" },
  ],
  [
    { src: "/landing/usa-tank.webp", alt: "At home in a USA tank top", ratio: "2/3" },
    { src: "/landing/mirror.webp", alt: "By a mirror in a striped sweater", ratio: "2/3" },
    { src: "/landing/hot-tub.webp", alt: "In a hot tub", ratio: "4/5" },
  ],
  [
    { src: "/landing/bike.webp", alt: "Selfie on a bike ride", ratio: "4/5" },
    { src: "/landing/white-shirt.webp", alt: "Selfie in an open white shirt", ratio: "2/3" },
    { src: "/landing/garden.webp", alt: "In a garden at night", ratio: "3/4" },
  ],
];
