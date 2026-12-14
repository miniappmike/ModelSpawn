import { beforeEach, describe, expect, it, vi } from "vitest";

const inserts: Record<string, unknown>[] = [];
let missingColumn = false;

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/ratelimit", () => ({ enforceRateLimit: vi.fn(async () => {}) }));
vi.mock("@/lib/reference-sheet", () => ({ attachGeneratedSheet: vi.fn(), SHEET_SLOTS: ["face", "body"] }));
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({
    user: { id: "u1" },
    supabase: {
      from: () => ({
        insert: (row: Record<string, unknown>) => {
          inserts.push(row);
          const fail = missingColumn && "last_name" in row;
          return {
            select: () => ({
              single: async () =>
                fail ? { data: null, error: { message: "Could not find the 'last_name' column of 'characters'" } } : { data: { id: "c1" }, error: null },
            }),
          };
        },
      }),
    },
  })),
}));

import { createPersona } from "@/app/(app)/reference-sheet/actions";

describe("createPersona last name", () => {
  beforeEach(() => {
    inserts.length = 0;
    missingColumn = false;
  });

  it("saves the optional last name", async () => {
    expect(await createPersona({ name: "Holly", lastName: " Rivers ", attested: true })).toMatchObject({ ok: true, id: "c1" });
    expect(inserts[0]).toMatchObject({ name: "Holly", last_name: "Rivers" });
  });

  it("leaves it out when empty", async () => {
    await createPersona({ name: "Holly", lastName: "", attested: true });
    expect("last_name" in inserts[0]).toBe(false);
  });

  it("still starts her before the migration has run", async () => {
    missingColumn = true;
    expect(await createPersona({ name: "Holly", lastName: "Rivers", attested: true })).toMatchObject({ ok: true });
    expect(inserts).toHaveLength(2);
    expect("last_name" in inserts[1]).toBe(false);
  });
});
