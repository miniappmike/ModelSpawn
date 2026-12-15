import { beforeAll, describe, expect, it } from "vitest";
import { bootDb } from "./boot";

// Migration 0047: faster row rules and the small grid copies of finished images, checked against every migration.
let t: Awaited<ReturnType<typeof bootDb>>;

beforeAll(async () => {
  t = await bootDb();
});

async function generation(u: string, path: string, expires: string, files: string[]) {
  await t.as(null, "postgres");
  for (const f of files) await t.db.query("insert into storage.objects (bucket_id, name) values ('generations', $1)", [f]);
  await t.db.query(
    `insert into public.generations (user_id, kind, status, provider, output_path, completed_at, expires_at)
     values ($1, 'inject', 'complete', 'p', $2, now(), ${expires})`,
    [u, path],
  );
}
async function visible(u: string) {
  await t.as(u);
  const r = await t.db.query<{ name: string }>("select name from storage.objects where bucket_id = 'generations' order by name");
  await t.as(null, "postgres");
  return r.rows.map((x) => x.name);
}

describe("grid copies of finished images", () => {
  it("the owner can read an image's grid copy under the same rule as the image, and it expires with it", async () => {
    const u = await t.newUser("thumb-a@x.com");
    await generation(u, `${u}/fresh.png`, "now() + interval '10 hours'", [`${u}/fresh.png`, `${u}/fresh.thumb.webp`]);
    await generation(u, `${u}/old.png`, "now() - interval '1 minute'", [`${u}/old.png`, `${u}/old.thumb.webp`]);
    expect(await visible(u)).toEqual([`${u}/fresh.png`, `${u}/fresh.thumb.webp`]);
  });

  it("never shows one person's images or grid copies to another, and nothing that isn't an image's copy", async () => {
    const [a, b] = [await t.newUser("thumb-b@x.com"), await t.newUser("thumb-c@x.com")];
    await generation(a, `${a}/mine.png`, "now() + interval '10 hours'", [`${a}/mine.png`, `${a}/mine.thumb.webp`, `${a}/other.webp`]);
    expect(await visible(b)).toEqual([]);
    expect(await visible(a)).toEqual([`${a}/mine.png`, `${a}/mine.thumb.webp`]);
  });
});

describe("row rules", () => {
  it("still only show people their own characters", async () => {
    const [a, b] = [await t.newUser("rls-a@x.com"), await t.newUser("rls-b@x.com")];
    await t.as(a);
    await t.db.query("insert into public.characters (user_id, name, provenance_attested_at) values ($1, 'Ava', now())", [a]);
    await expect(t.db.query("insert into public.characters (user_id, name, provenance_attested_at) values ($1, 'Nope', now())", [b])).rejects.toThrow(/row-level security/);
    await t.as(b);
    expect((await t.db.query("select name from public.characters")).rows).toEqual([]);
    await t.as(a);
    expect((await t.db.query("select name from public.characters")).rows).toEqual([{ name: "Ava" }]);
  });
});
