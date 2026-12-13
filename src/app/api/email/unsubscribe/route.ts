import { NextResponse } from "next/server";
import { env } from "@/env";
import { readUnsubscribeToken } from "@/lib/crm/unsubscribe-token";
import { setUnsubscribed } from "@/lib/crm/prefs";

export const runtime = "nodejs";

// One-click unsubscribe (RFC 8058): Gmail and Apple Mail POST here from their own "Unsubscribe" button.
export async function POST(req: Request) {
  const id = readUnsubscribeToken(new URL(req.url).searchParams.get("u"), env.ENCRYPTION_KEY);
  if (!id) return NextResponse.json({ error: "bad link" }, { status: 400 });
  await setUnsubscribed(id, true);
  return NextResponse.json({ ok: true });
}
