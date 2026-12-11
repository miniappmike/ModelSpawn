import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { bootDb } from "./boot";
import { FREE_LIMITS } from "@/lib/limits";

// The Beta Tester plan (migration 0042): no character limit, enforced by the database trigger.
let t: Awaited<ReturnType<typeof bootDb>>;
const character = (userId: string, name: string) =>
  t.db.query("insert into public.characters (user_id, name, provenance_attested_at) values ($1, $2, now())", [userId, name]);
const setPlan = async (id: string, plan: string) => {
  await t.as(null, "service_role");
  await t.db.query("update public.profiles set plan = $2 where id = $1", [id, plan]);
};

beforeAll(async () => {
  t = await bootDb();
});

describe("Beta Tester plan", () => {
  it("replaces 0041's account_type column", async () => {
    const r = await t.db.query("select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'account_type'");
    expect(r.rows).toHaveLength(0);
  });

  it("moves anyone marked Beta Tester in 0041 onto the plan, and leaves Pro alone (safe to run again)", async () => {
    const [b, pro, std] = [await t.newUser("old-beta@x.com"), await t.newUser("old-pro@x.com"), await t.newUser("old-std@x.com")];
    await t.db.exec("reset role; alter table public.profiles add column account_type text not null default 'standard'");
    await t.db.query("update public.profiles set account_type = 'beta_tester' where id = any($1)", [[b, pro]]);
    await t.db.query("update public.profiles set plan = 'pro' where id = $1", [pro]);
    await t.db.exec(readFileSync(join(__dirname, "../../supabase/migrations/0042_beta_plan.sql"), "utf8"));
    const r = await t.db.query<{ id: string; plan: string }>("select id, plan from public.profiles where id = any($1)", [[b, pro, std]]);
    const plan = Object.fromEntries(r.rows.map((x) => [x.id, x.plan]));
    expect([plan[b], plan[pro], plan[std]]).toEqual(["beta", "pro", "free"]);
  });

  it("is one of the allowed plans, and nothing else is", async () => {
    const u = await t.newUser("plan@x.com");
    await setPlan(u, "beta");
    await expect(setPlan(u, "vip")).rejects.toThrow(/profiles_plan_check/);
  });

  it("lets a Beta Tester make more characters than the free limit", async () => {
    const u = await t.newUser("beta@x.com");
    await setPlan(u, "beta");
    await t.as(u);
    for (let i = 0; i < FREE_LIMITS.characters + 3; i++) await character(u, `c${i}`);
  });

  it("brings the free limit back when moved to Free", async () => {
    const u = await t.newUser("was-beta@x.com");
    await setPlan(u, "beta");
    await t.as(u);
    await character(u, "a");
    await character(u, "b");
    await setPlan(u, "free");
    await t.as(u);
    await expect(character(u, "c")).rejects.toThrow(/character_limit_reached/);
  });

  it("can't be set by the user from the browser", async () => {
    const u = await t.newUser("self@x.com");
    await t.as(u);
    await t.db.query("update public.profiles set plan = 'beta' where id = $1", [u]);
    await t.as(null, "service_role");
    const r = await t.db.query<{ plan: string }>("select plan from public.profiles where id = $1", [u]);
    expect(r.rows[0].plan).toBe("free");
  });
});
