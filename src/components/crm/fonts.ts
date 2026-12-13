import localFont from "next/font/local";

// The New Drop flyer's fonts, so the live preview in Admin matches the picture that's emailed.
export const flyerScript = localFont({ src: "../../assets/fonts/yellowtail.ttf", display: "block" });
export const flyerBlack = localFont({ src: "../../assets/fonts/archivo-black.ttf", display: "block" });
export const flyerInter = localFont({
  src: [
    { path: "../../assets/fonts/inter-600.ttf", weight: "600" },
    { path: "../../assets/fonts/inter-800.ttf", weight: "800" },
  ],
  display: "block",
});
