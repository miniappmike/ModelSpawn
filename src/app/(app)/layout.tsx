import { TimezoneSync } from "@/components/timezone-sync";
import { AppHeader } from "@/components/app-header";
import { AppFooter } from "@/components/app-footer";
import { ModelRefusedToast, PageModelBox } from "@/components/page-model";
import { getAppConfig } from "@/lib/app-config";
import { modelChoices } from "@/lib/model-choices";
import { GenerationTray } from "@/components/generation-tray";
import { ImageViewer } from "@/components/image-viewer";
import { StaleImageRefresher } from "@/components/stale-image-refresher";
import { OutOfTokens } from "@/components/out-of-tokens";
import { PaymentConfirmed } from "@/components/payment-confirmed";
import { PasteRouter } from "@/components/paste-router";
import { MobileDock } from "@/components/mobile-nav";
import { HistoryLauncher } from "@/components/history-launcher";
import { ResumeTracker } from "@/components/resume-tracker";
import { requireUser } from "@/lib/auth";
import { AppProvider } from "@/components/app-context";
import { entitlements, loadProfile } from "@/lib/entitlements";
import { RenewBanner, bannerWindow } from "@/components/renew-banner";
import { adminClient } from "@/lib/supabase/admin";
import { loadGenerationState } from "@/lib/generation-access";

// Opening the Images tab finishes any job that completed while you were away, which downloads and stores the image.
// The tool pages without a limit of their own (UGC, Art to Real, Reference sheet, Library, Characters) write prompts and
// read her sheets with the text model, which can take minutes on the platform's key: same limit as Inject.
export const maxDuration = 300;

// The signed-in app is never shown in search results (robots.txt also keeps crawlers out; see src/lib/seo.ts).
export const metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, supabase } = await requireUser();
  const [{ enabled: generation, hasImageKey, confirmed }, plan, profile, { data: settings }, config] = await Promise.all([
    loadGenerationState(supabase, user.id),
    entitlements.planOf(user.id),
    loadProfile(user.id),
    supabase.from("user_settings").select("prefs").eq("user_id", user.id).maybeSingle(),
    getAppConfig(),
  ]);
  const models = modelChoices({ prefs: settings?.prefs, pro: plan !== "free", hasImageKey, generation, config });
  // Only when the reminder is due: was their latest Pro paid with Telegram (which renews by itself)?
  let autoRenews = false;
  if (bannerWindow(profile?.proUntil ?? null)) {
    const { data } = await adminClient().from("orders").select("provider").eq("user_id", user.id).eq("kind", "pro").eq("status", "paid").order("paid_at", { ascending: false }).limit(1).maybeSingle();
    autoRenews = data?.provider === "telegram";
  }
  return (
    <AppProvider value={{ generation, imageKey: hasImageKey, generationConfirmed: confirmed, pro: plan !== "free", billing: plan !== "free" && hasImageKey ? "own" : "credits", models }}>
      <div className="min-h-screen">
        <TimezoneSync />
        <ResumeTracker />
        <AppHeader email={user.email ?? "Account"} admin={plan === "admin"} />
        <RenewBanner proUntil={profile?.proUntil ?? null} manualPro={profile?.manualPro ?? false} autoRenews={autoRenews} />
        {/* The footer below leaves the room for the phone dock and the generation tray. */}
        <PageModelBox />
        <main className="mx-auto max-w-6xl 2xl:max-w-[88rem] p-4 pb-10 max-sm:pt-1 sm:p-6 sm:pb-12">{children}</main>
        <AppFooter />
        <ModelRefusedToast />
        <MobileDock />
        <HistoryLauncher />
        {generation && <GenerationTray />}
        <ImageViewer />
        <StaleImageRefresher />
        <PasteRouter />
        <OutOfTokens />
        <PaymentConfirmed />
      </div>
    </AppProvider>
  );
}
