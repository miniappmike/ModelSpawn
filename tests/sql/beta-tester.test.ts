import { beforeAll, describe, expect, it } from "vitest";
import { bootDb } from "./boot";
import { FREE_LIMITS } from "@/lib/limits";

// Beta Tester accounts (migration 0041): no character limit, enforced by the database trigger.
let t: Awaited<ReturnType<typeof bootDb>>;
const character = (userId: string, name: string) =>
  t.db.query("insert into public.characters (user_id, name, provenance_attested_at) values ($1, $2, now())", [userId, name]);
const setType = async (id: string, type: string) => {
  await t.as(null, "service_role");
  await t.db.query("update public.profiles set account_type = $2 where id = $1", [id, type]);
};

beforeAll(async () => {
  t = await bootDb();
});

describe("account type", () => {
  it("is standard for new accounts", async () => {
    const u = await t.newUser("new@x.com");
    const r = await t.db.query<{ account_type: string }>("select account_type from public.profiles where id = $1", [u]);
    expect(r.rows[0].account_type).toBe("standard");
  });

  it("only accepts known types", async () => {
    const u = await t.newUser("bad@x.com");
    await expect(setType(u, "vip")).rejects.toThrow(/profiles_account_type_check/);
  });

  it("lets a free Beta Tester make more characters than the free limit", async () => {
    const u = await t.newUser("beta@x.com");
    await setType(u, "beta_tester");
    await t.as(u);
    for (let i = 0; i < FREE_LIMITS.characters + 3; i++) await character(u, `c${i}`);
  });

  it("brings the free limit back when switched to standard", async () => {
    const u = await t.newUser("was-beta@x.com");
    await setType(u, "beta_tester");
    await t.as(u);
    await character(u, "a");
    await character(u, "b");
    await setType(u, "standard");
    await t.as(u);
    await expect(character(u, "c")).rejects.toThrow(/character_limit_reached/);
  });

  it("still limits a standard free account", async () => {
    const u = await t.newUser("std@x.com");
    await t.as(u);
    for (let i = 0; i < FREE_LIMITS.characters; i++) await character(u, `c${i}`);
    await expect(character(u, "one too many")).rejects.toThrow(/character_limit_reached/);
  });

  it("can't be set by the user from the browser", async () => {
    const u = await t.newUser("self@x.com");
    await t.as(u);
    await t.db.query("update public.profiles set account_type = 'beta_tester' where id = $1", [u]);
    await t.as(null, "service_role");
    const r = await t.db.query<{ account_type: string }>("select account_type from public.profiles where id = $1", [u]);
    expect(r.rows[0].account_type).toBe("standard");
  });
});
