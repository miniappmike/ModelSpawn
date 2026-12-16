import { PageIntro } from "@/components/page-intro";
import { Library } from "@/components/library";
import { LibraryRefresh } from "@/components/library-refresh";
import { LibraryTabs } from "@/components/library-tabs";
import { ModelSwitch } from "@/components/page-model";
import { PromptLibrary } from "@/components/prompt-library";

export const metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab === "prompts" ? "prompts" : "images";
  return (
    <div>
      {/* Prompts tab makes images: its Image model button, where the tool pages have it. */}
      {tab === "prompts" && <ModelSwitch kinds={["image"]} className="-mt-1 mb-3 sm:-mt-1" />}
      <PageIntro title="Library" short="Your images and prompts.">
        Every image you&apos;ve made that is still active (kept 72 hours), and every prompt you&apos;ve saved.
      </PageIntro>
      <LibraryTabs tab={tab} action={tab === "images" ? <LibraryRefresh /> : undefined} />
      {tab === "images" ? <Library /> : <PromptLibrary />}
    </div>
  );
}
