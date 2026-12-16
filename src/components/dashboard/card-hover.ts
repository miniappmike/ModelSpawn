/**
 * The dashboard's two big photo cards (the model you're working on and the trending persona): with a mouse, the card
 * rises 4px and its border and pink glow brighten, like the Vibes card on her page. Touch screens see no change;
 * the rise is skipped for reduced motion.
 */
export const CARD_HOVER =
  "transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)]:hover:border-brand-500/55 [@media(hover:hover)]:hover:shadow-[0_0_0_1px_rgb(249_39_118/0.35),0_14px_40px_-8px_rgb(249_39_118/0.45),0_0_28px_rgb(249_39_118/0.25)] [@media(hover:hover)]:motion-safe:hover:-translate-y-1";
