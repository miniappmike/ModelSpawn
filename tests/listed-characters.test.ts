import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

const calls: { ids?: string[]; states?: string[] } = {};
let answer: { data: { source_character_id: string }[] | null; error: unknown } = { data: [], error: null };
let throws = false;

vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => {
    if (throws) throw new Error("no service key");
    const q = {
      select: () => q,
      in: (col: string, vals: string[]) => {
        if (col === "source_character_id") calls.ids = vals;
        else {
          calls.states = vals;
          return Promise.resolve(answer);
        }
        return q;
      },
    };
    return { from: () => q };
  },
}));

import { menuCharacters, withoutListed } from "@/lib/listed-characters";

const rows = [{ id: "greta" }, { id: "nova" }, { id: "mila" }];

describe("withoutListed", () => {
  beforeEach(() => {
    answer = { data: [], error: null };
    throws = false;
    calls.ids = calls.states = undefined;
  });

  it("drops characters that are for sale, mid-checkout or sold", async () => {
    answer = { data: [{ source_character_id: "greta" }, { source_character_id: "mila" }], error: null };
    expect(await withoutListed(rows)).toEqual([{ id: "nova" }]);
    expect(calls.ids).toEqual(["greta", "nova", "mila"]);
    expect(calls.states).toEqual(["available", "reserved", "sold"]);
  });

  it("keeps everyone when nothing is listed, and skips the lookup for an empty list", async () => {
    expect(await withoutListed(rows)).toEqual(rows);
    expect(await withoutListed(null)).toEqual([]);
  });

  it("keeps the list as it was when the lookup fails", async () => {
    answer = { data: null, error: { message: "boom" } };
    expect(await withoutListed(rows)).toEqual(rows);
    throws = true;
    expect(await withoutListed(rows)).toEqual(rows);
  });

  it("keeps listed characters the admin opened a tool with", async () => {
    answer = { data: [{ source_character_id: "greta" }, { source_character_id: "mila" }], error: null };
    expect(await withoutListed(rows, ["greta"])).toEqual([{ id: "greta" }, { id: "nova" }]);
  });
});

describe("menuCharacters", () => {
  it("keeps only the listed character the page was opened with", async () => {
    answer = { data: [{ source_character_id: "greta" }, { source_character_id: "mila" }], error: null };
    expect(await menuCharacters(rows, "mila")).toEqual([{ id: "nova" }, { id: "mila" }]);
    expect(await menuCharacters(rows)).toEqual([{ id: "nova" }]);
  });
});
