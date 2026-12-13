import { beforeAll, describe, expect, it } from "vitest";
import { bootDb } from "./boot";

// Admin → CRM (migration 0043): the CRM tables are for the server only; email_prefs is each person's own row.
let t: Awaited<ReturnType<typeof bootDb>>;

beforeAll(async () => {
  t = await bootDb();
});

const TABLES = ["crm_templates", "crm_rules", "crm_followups", "crm_notes", "crm_blasts", "crm_emails", "crm_settings"];

describe("CRM tables", () => {
  it("seeds the starter templates and rules once", async () => {
    await t.as(null, "postgres");
    const tpl = await t.db.query<{ n: number }>("select count(*)::int n from public.crm_templates");
    const rules = await t.db.query<{ kind: string; enabled: boolean; template_id: string | null }>("select kind, enabled, template_id from public.crm_rules order by kind");
    expect(tpl.rows[0].n).toBe(6);
    expect(rules.rows.map((r) => r.kind)).toEqual(["beta_checkin", "inactive", "left_checkout", "out_of_tokens", "pro_renews", "signup_no_character"]);
    expect(rules.rows.every((r) => r.template_id)).toBe(true);
    expect(rules.rows.filter((r) => r.enabled).map((r) => r.kind).sort()).toEqual(["left_checkout", "out_of_tokens", "pro_renews", "signup_no_character"]);
  });

  it("keeps no discount or promo code in the starter templates", async () => {
    await t.as(null, "postgres");
    const r = await t.db.query<{ body: string; subject: string }>("select subject, body from public.crm_templates");
    for (const row of r.rows) expect(`${row.subject} ${row.body}`).not.toMatch(/discount|promo|% off|coupon/i);
  });

  it("can't be read or written by signed-in people or visitors", async () => {
    const u = await t.newUser("crm-reader@x.com");
    for (const role of ["authenticated", "anon"] as const) {
      await t.as(role === "anon" ? null : u, role);
      for (const table of TABLES) await expect(t.db.query(`select * from public.${table} limit 1`)).rejects.toThrow(/permission denied/);
    }
    await t.as(u);
    await expect(t.db.query("insert into public.crm_followups (user_id, kind, reason) values ($1, 'manual', 'x')", [u])).rejects.toThrow(/permission denied/);
  });

  it("is open to the server (service role)", async () => {
    const u = await t.newUser("crm-target@x.com");
    await t.as(null, "service_role");
    await t.db.query("insert into public.crm_followups (user_id, kind, reason) values ($1, 'manual', 'Check in')", [u]);
    const r = await t.db.query<{ n: number }>("select count(*)::int n from public.crm_followups where user_id = $1", [u]);
    expect(r.rows[0].n).toBe(1);
  });

  it("keeps one settings row", async () => {
    await t.as(null, "postgres");
    await expect(t.db.query("insert into public.crm_settings (id) values (2)")).rejects.toThrow(/check/);
  });

  it("has a private bucket for attachments", async () => {
    await t.as(null, "postgres");
    const r = await t.db.query<{ public: boolean }>("select public from storage.buckets where id = 'crm-files'");
    expect(r.rows[0].public).toBe(false);
  });
});

describe("email_prefs", () => {
  it("lets people read and change only their own choices", async () => {
    const a = await t.newUser("prefs-a@x.com");
    const b = await t.newUser("prefs-b@x.com");
    await t.as(a);
    await t.db.query("insert into public.email_prefs (user_id, drops, tips, unsubscribed_at) values ($1, false, false, now())", [a]);
    await t.db.query("update public.email_prefs set unsubscribed_at = null, drops = true where user_id = $1", [a]);
    const mine = await t.db.query<{ drops: boolean; unsubscribed_at: string | null }>("select drops, unsubscribed_at from public.email_prefs where user_id = $1", [a]);
    expect(mine.rows[0]).toEqual({ drops: true, unsubscribed_at: null });
    await expect(t.db.query("insert into public.email_prefs (user_id) values ($1)", [b])).rejects.toThrow(/row-level security/);
    await t.as(b);
    const theirs = await t.db.query("select * from public.email_prefs where user_id = $1", [a]);
    expect(theirs.rows).toHaveLength(0);
    await t.db.query("update public.email_prefs set drops = false where user_id = $1", [a]);
    await t.as(a);
    const still = await t.db.query<{ drops: boolean }>("select drops from public.email_prefs where user_id = $1", [a]);
    expect(still.rows[0].drops).toBe(true);
  });

  it("is closed to visitors and can't be deleted by its owner", async () => {
    const a = await t.newUser("prefs-c@x.com");
    await t.as(null, "anon");
    await expect(t.db.query("select * from public.email_prefs")).rejects.toThrow(/permission denied/);
    await t.as(a);
    await expect(t.db.query("delete from public.email_prefs where user_id = $1", [a])).rejects.toThrow(/permission denied/);
  });
});
