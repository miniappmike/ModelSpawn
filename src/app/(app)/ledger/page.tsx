import { LedgerActivity } from "@/components/ledger-activity";
import { LedgerView } from "@/components/ledger-view";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Ledger" };

export default async function LedgerPage() {
  await requireUser();
  return (
    <div className="max-w-5xl">
      <h1 className="page-title">Ledger</h1>
      <p className="mt-2 max-w-4xl text-sm leading-relaxed text-neutral-400">
        Everything on your account in one place: what you bought, the tokens you got and used, and every AI call with what it cost.
      </p>
      <LedgerActivity />
      <h2 className="mt-10 font-display text-lg font-bold text-neutral-50">Spend with your own keys</h2>
      <p className="mt-0.5 max-w-4xl text-sm leading-relaxed text-neutral-400">What you&apos;ve spent on each API platform. Press Refresh for your newest calls and final charges (once every 15 minutes).</p>
      <LedgerView />
    </div>
  );
}
