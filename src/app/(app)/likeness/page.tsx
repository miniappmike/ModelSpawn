import { CreateCharacterFirst } from "@/components/inject-tabs";
import { LikenessChecker } from "@/components/likeness-checker";
import { requireUser } from "@/lib/auth";
import { referenceList } from "@/lib/character-images";
import { characterAvatars } from "@/lib/character-avatars";
import { menuCharacters } from "@/lib/listed-characters";
import { revisedRun, REFERENCES_RUN, type RevisedRun } from "@/lib/revised-run";
import { PageIntro } from "@/components/page-intro";

export const metadata = { title: "Likeness" };

// Calls a vision model with several images.
// The full report is one or two vision calls with several images (each may take up to 170 s); 60 s cut it off and the
// page showed "An unexpected response was received from the server" after the calls were already paid for.
export const maxDuration = 300;

/**
 * The prompt the person wrote for an image: its History prompt when it was made from one, or their own Edit prompt.
 * Other images were sent with a prompt the server framed, which isn't one they could revise and run again, so none.
 */
async function promptFor(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
  g: { kind: string; prompt: string | null; params: { history_id?: string } | null },
): Promise<{ prompt: string; run: RevisedRun }> {
  const historyId = g.params?.history_id;
  if (historyId) {
    // "*" so this works before migration 0009 (extra images) and 0010 (meta).
    const { data: h } = await supabase.from("prompt_history").select("*").eq("id", historyId).maybeSingle();
    if (h?.prompt)
      return {
        prompt: String(h.prompt).slice(0, 6000),
        run: revisedRun({ kind: h.kind, meta: h.meta ?? null, imagePath: h.image_path ?? null, extraPaths: h.extra_image_paths ?? [] }),
      };
  }
  // An Edit is sent as their prompt with the makeup rule added; leave the rule off.
  return { prompt: g.kind === "edit" && g.prompt ? g.prompt.split(/ (?:MAKEUP STAYS:|Her makeup and nail polish are exactly those in )/)[0].slice(0, 6000) : "", run: REFERENCES_RUN };
}

export default async function LikenessPage({ searchParams }: { searchParams: Promise<{ character?: string; generation?: string }> }) {
  const { supabase, user } = await requireUser();
  const params = await searchParams;
  const { data } = await supabase
    .from("characters")
    .select("id, name, profile_photo_path, face_sheet_path, body_sheet_path, reference_paths")
    .order("name");
  // Characters on the marketplace (for sale or sold) aren't in the menus, except the one opened with ?character= ("Prompt with her").
  const chars = await menuCharacters(data, params.character);
  const photos = await characterAvatars(supabase, chars);
  const characters = chars.map((c) => ({ id: c.id, name: c.name, ready: referenceList(c).length > 0, photo: photos.get(c.id) ?? null }));

  // "See likeness" on a generated image opens it here, ready to check, with the prompt it was made from.
  let generated: { id: string; url: string; prompt: string; run: RevisedRun } | null = null;
  if (params.generation && /^[0-9a-f-]{36}$/i.test(params.generation)) {
    const { data: g } = await supabase.from("generations").select("id, kind, prompt, params, output_path, status").eq("id", params.generation).maybeSingle();
    if (g?.output_path && g.status === "complete") {
      const [{ data: s }, prompt] = await Promise.all([
        supabase.storage.from("generations").createSignedUrl(g.output_path as string, 3600),
        promptFor(supabase, g),
      ]);
      if (s) generated = { id: g.id as string, url: s.signedUrl, ...prompt };
    }
  }
  const initialCharacter = characters.some((c) => c.id === params.character) ? params.character : undefined;

  return (
    <div>
      <PageIntro title="Likeness" short="Score an image against your character and get a fixed prompt.">
        Made an image? Upload it to see how much it looks like your character, trait by trait, and get a fixed prompt to try again.
      </PageIntro>
      {characters.length === 0 ? (
        <CreateCharacterFirst />
      ) : (
        <LikenessChecker characters={characters} initialCharacterId={initialCharacter} generated={generated} />
      )}
    </div>
  );
}
