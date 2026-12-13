import { KeyGuide } from "@/components/key-guide/key-guide";

export const metadata = {
  title: "Get an API key",
  description: "How to get your own SpicyAPI key and add it to ModelSpawn, step by step.",
  alternates: { canonical: "/get-a-key" },
};

/** The step-by-step guide to getting your own SpicyAPI key. Every "Get an API key" link on the site opens it. */
export default function GetAKeyPage() {
  return <KeyGuide />;
}
