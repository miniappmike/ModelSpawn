import { HowItWorks } from "@/components/how-it-works";
import { VariantsTool } from "@/components/variants-tool";
import { CreateCharacterFirst } from "@/components/inject-tabs";
import { requireUser } from "@/lib/auth";
import { referenceList } from "@/lib/character-images";
import { characterAvatars } from "@/lib/character-avatars";
import { menuCharacters } from "@/lib/listed-characters";
import { PageIntro } from "@/components/page-intro";

export const metadata = { title: "Variants" };

// Calls a vision model with several images (Variants, Carousel), and may read her sheets first: same limit as Inject.
export const maxDuration = 300;

export default async function VariantsPage({ searchParams }: { searchParams: Promise<{ character?: string }> }) {
  const { character } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("characters")
    .select("id, name, profile_photo_path, face_sheet_path, body_sheet_path, reference_paths")
    .order("name");
  // Characters on the marketplace (for sale or sold) aren't in the menus, except the one opened with ?character= ("Prompt with her").
  const chars = await menuCharacters(data, character);
  const photos = await characterAvatars(supabase, chars);
  const characters = chars.map((c) => ({
    id: c.id,
    name: c.name,
    ready: referenceList(c).length > 0,
    hasSheet: !!(c.face_sheet_path || c.body_sheet_path),
    photo: photos.get(c.id) ?? null,
  }));

  return (
    <div>
      <PageIntro title="Variants" short="New takes of an image you love, or a day of moments built from it.">
        Got an image you love? Photoshoot makes new takes of the same scene, and Moments plans shots from throughout her day, built from this one.
      </PageIntro>
      <HowItWorks steps={[
        { title: "Pick your character", body: "Who appears in every take." },
        { title: "Add an image", body: "The photo you want new versions of, plus optional extras for the vibe." },
        { title: "Choose what changes", body: "Write the takes or moments, then generate them one by one or all at once." },
      ]} />
      {characters.length ? <VariantsTool characters={characters} initialCharacterId={characters.some((c) => c.id === character) ? character : undefined} /> : <CreateCharacterFirst />}
    </div>
  );
}
