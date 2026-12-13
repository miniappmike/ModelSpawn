import { UnsubscribeCard } from "@/components/unsubscribe-card";

export const metadata = { title: "Unsubscribed", robots: { index: false } };

// Where the tiny "Unsubscribe" link at the bottom of every ModelSpawn email leads.
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ u?: string }> }) {
  const { u } = await searchParams;
  return (
    <div className="flex min-h-[60vh] items-center justify-center py-6">
      <UnsubscribeCard token={typeof u === "string" ? u : ""} />
    </div>
  );
}
