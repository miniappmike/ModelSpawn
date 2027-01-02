import { HowItWorks } from "@/components/how-it-works";
import { ArtToReal } from "@/components/art-to-real";
import { requireUser } from "@/lib/auth";
import { referenceList } from "@/lib/character-images";
import { characterAvatars } from "@/lib/character-avatars";
import { menuCharacters } from "@/lib/listed-characters";
import { PageIntro } from "@/components/page-intro";

export const metadata = { title: "Art to Real" };

export default async function ArtToRealPage({ searchParams }: { searchParams: Promise<{ character?: string }> }) {
  const { character } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("characters").select("id, name, profile_photo_path, face_sheet_path, body_sheet_path, reference_paths").order("name");
  // Characters on the marketplace (for sale or sold) aren't in the menus, except the one opened with ?character= ("Prompt with her").
  const chars = await menuCharacters(data, character);
  const photos = await characterAvatars(supabase, chars);
  const characters = chars.map((c) => ({ id: c.id, name: c.name, ready: referenceList(c).length > 0, photo: photos.get(c.id) ?? null }));
  return (
    <div>
      <PageIntro title="Art to Real" short="Turn any artwork into a realistic photo.">
        Turn anime, a drawing, a render or any artwork into a realistic photo of a real woman: real skin, natural proportions, a real room, real clothes.
        Import one of your characters to put her in it instead.
      </PageIntro>
      <HowItWorks steps={[
        { title: "Add your artwork", body: "Anime, a drawing or a render. Up to 10 at once." },
        { title: "Pick a character", body: "Optional. Leave it empty to make the drawn woman real as she is." },
        { title: "Make Real", body: "Each artwork becomes a realistic photo." },
      ]} />
      <ArtToReal characters={characters} initialCharacterId={characters.some((c) => c.id === character) ? character : undefined} />
    </div>
  );
}
