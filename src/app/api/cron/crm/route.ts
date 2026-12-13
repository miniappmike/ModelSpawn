import { NextResponse } from "next/server";
import { env } from "@/env";
import { isAuthorizedCron } from "@/lib/cleanup";
import { loadCrmPeople, syncRuleFollowups } from "@/lib/crm/data";

export const runtime = "nodejs";
export const maxDuration = 60;

// Daily (vercel.json): the CRM's alert rules add follow-ups to Admin → CRM. Nothing is emailed here; the admin sends.
export async function GET(req: Request) {
  if (!env.CRON_SECRET) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (!isAuthorizedCron(req.headers.get("authorization"), env.CRON_SECRET)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const people = await loadCrmPeople();
  if (!people) return NextResponse.json({ ok: false, error: "run migration 0043" });
  return NextResponse.json({ ok: true, added: await syncRuleFollowups(people) });
}
