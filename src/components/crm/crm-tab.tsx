import { emailStatus } from "@/lib/crm/mailer";
import {
  appUrl,
  loadBlastListings,
  loadBlasts,
  loadCrmPeople,
  loadCrmSettings,
  loadListingViewers,
  loadOpenFollowups,
  loadRules,
  loadSent,
  loadTemplates,
  syncRuleFollowups,
} from "@/lib/crm/data";
import { Blasts } from "./blasts";
import { CrmNav } from "./crm-nav";
import type { CrmView } from "@/lib/crm/views";
import { Followups } from "./followups";
import { Rules } from "./rules";
import { Sent } from "./sent";
import { Templates } from "./templates";

/** Admin → CRM. Each view loads only what it shows. */
export async function CrmTab({ view, listing }: { view: CrmView; listing: string | null }) {
  const people = await loadCrmPeople();
  if (!people) {
    return (
      <div className="rounded-xl border border-amber-400/40 bg-amber-400/5 p-5 text-sm text-amber-200">
        Run migration <b>0043_crm.sql</b> in Supabase (SQL editor) to turn on the CRM.
      </div>
    );
  }
  // Rules run when the CRM opens as well as daily, so new matches show straight away.
  if (view === "followups") await syncRuleFollowups(people).catch(() => 0);
  const [settings, followups, templates] = await Promise.all([loadCrmSettings(), loadOpenFollowups(), loadTemplates()]);
  const status = emailStatus();
  const url = appUrl();

  let body: React.ReactNode = null;
  if (view === "followups") {
    const [listings, dropped] = await Promise.all([settings.remindDrops ? loadBlastListings() : [], settings.remindPriceDrops ? loadBlastListings("price") : []]);
    const newDrops = listings.filter((l) => !l.blasted && l.publishedAt && Date.now() - Date.parse(l.publishedAt) < 14 * 86_400_000).map((l) => ({ id: l.id, name: l.name }));
    const fresh = dropped.filter((l) => !l.priceEmailed && l.droppedAt && Date.now() - Date.parse(l.droppedAt) < 14 * 86_400_000);
    const viewers = await loadListingViewers(fresh.map((l) => l.id));
    const reachable = new Set(people.filter((p) => !!p.email && !p.isAdmin && !p.unsubscribed && !p.dropsOff).map((p) => p.id));
    const priceDrops = fresh
      .map((l) => ({ id: l.id, name: l.name, wasCents: l.wasCents!, priceCents: l.priceCents, viewers: (viewers[l.id] ?? []).filter((v) => v.views > 0 && reachable.has(v.userId)).length }))
      .filter((l) => l.viewers > 0);
    body = <Followups people={people} followups={followups} templates={templates} signature={settings.signature} appUrl={url} from={status.from} newDrops={newDrops} priceDrops={priceDrops} />;
  } else if (view === "templates") {
    body = <Templates templates={templates} signature={settings.signature} appUrl={url} from={status.from} />;
  } else if (view === "rules") {
    body = <Rules rules={await loadRules()} templates={templates} />;
  } else if (view === "sent") {
    const [emails, blasts] = await Promise.all([loadSent(), loadBlasts()]);
    body = <Sent emails={emails} blasts={blasts} />;
  } else {
    const kind = view === "prices" ? ("price" as const) : ("drop" as const);
    const [listings, blasts] = await Promise.all([loadBlastListings(kind), loadBlasts()]);
    const viewers = kind === "price" ? await loadListingViewers(listings.map((l) => l.id)) : {};
    body = (
      <Blasts
        key={kind}
        kind={kind}
        viewers={viewers}
        listings={listings}
        blasts={blasts}
        people={people}
        signature={settings.signature}
        remindDrops={kind === "price" ? settings.remindPriceDrops : settings.remindDrops}
        audiences={settings.audiences}
        initialListing={listing}
        blastFrom={status.blastFrom}
        emailReady={status.resend || status.gmail}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <CrmNav view={view} open={followups.filter((f) => people.some((p) => p.id === f.user_id)).length} signature={settings.signature} appUrl={url} status={status} />
      {body}
    </div>
  );
}
