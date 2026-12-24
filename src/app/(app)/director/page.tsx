import { HowItWorks } from "@/components/how-it-works";
import { DirectorTool } from "@/components/director-tool";
import { CreateCharacterFirst } from "@/components/inject-tabs";
import { requireUser } from "@/lib/auth";
import { characterAvatars } from "@/lib/character-avatars";
import { menuCharacters } from "@/lib/listed-characters";
import { PageIntro } from "@/components/page-intro";

export const metadata = { title: "Director" };

// Pressing Generate writes the prompt with a text model (and may read her sheets first) before the image starts: same
// limit as Inject.
export const maxDuration = 300;

export default async function DirectorPage({ searchParams }: { searchParams: Promise<{ character?: string }> }) {
  const { character } = await searchParams;
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("characters").select("id, name, profile_photo_path, face_sheet_path, body_sheet_path, reference_paths").order("name");
  // Characters on the marketplace (for sale or sold) aren't in the menus, except the one opened with ?character= ("Prompt with her").
  const chars = await menuCharacters(data, character);
  const photos = await characterAvatars(supabase, chars);
  const characters = chars.map((c) => ({
    id: c.id,
    name: c.name,
    // Director always sends both sheets, so she needs both.
    ready: !!c.face_sheet_path && !!c.body_sheet_path,
    photo: photos.get(c.id) ?? null,
  }));
  return (
    <div>
      <PageIntro title="Director" short="Describe the shot in your own words. We write the prompt.">
        Pick a character and say what you want to see, in your own words. The prompt is written for you behind the scenes, with her face and body sheets locked in.
      </PageIntro>
      <HowItWorks steps={[
        { title: "Pick your character", body: "Who is in the shot." },
        { title: "Describe the shot", body: "Say what you want in your own words: the pose, outfit, place and mood." },
        { title: "Write, then generate", body: "Get the prompt, then generate it or copy it to use anywhere." },
      ]} />
      {characters.length ? <DirectorTool characters={characters} initialCharacterId={characters.some((c) => c.id === character && c.ready) ? character : undefined} /> : <CreateCharacterFirst />}
    </div>
  );
}
