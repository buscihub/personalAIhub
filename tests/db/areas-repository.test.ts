import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { AreaInput } from "@/lib/core/area-schema";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  signedInClient,
  type DbClient,
  type TestUser,
} from "@/tests/helpers/users";

// Task 1.7: the repository of the areas against the local database. The client of the request
// (cookies) is replaced by one signed in here: RLS and triggers are the real ones.

let session: DbClient;
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => session,
}));

const repository = await import("@/lib/core/areas");
const {
  createArea,
  deleteArea,
  getArea,
  isArchivedArea,
  listAreas,
  moveArea,
  setAreaArchived,
  updateArea,
} = repository;

const OWNER = "repo-areas-owner@example.invalid";
const OTHER = "repo-areas-other@example.invalid";
const NO_ONE = "00000000-0000-4000-8000-000000000000";

let user: TestUser;
let owner: DbClient;
let ownerAal1: DbClient;
let other: DbClient;

const input = (name: string, fields: Partial<AreaInput> = {}): AreaInput => ({
  name,
  emoji: null,
  color: null,
  ...fields,
});

async function create(name: string, fields: Partial<AreaInput> = {}) {
  const result = await createArea(input(name, fields));
  if (!result.ok) throw new Error(result.reason);
  return result.area;
}

// The active areas, in order.
const order = async () =>
  (await listAreas()).filter((area) => !area.archived).map(({ name }) => name);

// Every column, as the owner sees them.
async function rows() {
  const { data, error } = await owner.from("areas").select().order("id");
  if (error) throw error;
  return data;
}
const sortOrder = async (name: string) =>
  (await rows()).find((row) => row.name === name)!.sort_order;

beforeAll(async () => {
  user = await createTestUser(OWNER);
  owner = (await enrollTotp(user)).client;
  ownerAal1 = await signedInClient(user);
  other = (await enrollTotp(await createTestUser(OTHER))).client;
}, 30_000);

afterAll(async () => {
  await deleteUsersByEmail(OWNER);
  await deleteUsersByEmail(OTHER);
});

// Out of the way, under a name nobody uses, before everything else: an area in use cannot be
// deleted. (Not deleting and creating the user again: the second factor makes that slow.)
let run = 0;
beforeEach(async () => {
  session = owner;
  run += 1;
  for (const { id } of await rows())
    await owner
      .from("areas")
      .update({ name: `${run} ${id}`, archived: true, sort_order: -1000 })
      .eq("id", id)
      .throwOnError();
});

describe("delete", () => {
  // Written with the owner's own client: the tasks and the notes are not this repository's.
  async function use(areaId: string, tasks: number, notes: number) {
    for (let i = 0; i < tasks; i += 1)
      await owner
        .from("tasks")
        // A done one is enough too.
        .insert({
          title: `T${i}`,
          area_id: areaId,
          status: i ? "todo" : "done",
        })
        .throwOnError();
    for (let i = 0; i < notes; i += 1)
      await owner
        .from("notes")
        .insert({
          title: `N${i}`,
          area_id: areaId,
          status: i ? "active" : "abandoned",
        })
        .throwOnError();
  }

  it("deletes an area that nothing uses, also an archived one", async () => {
    const active = await create("Vuota");
    const archived = await create("Vuota archiviata");
    await setAreaArchived(archived.id, true);

    for (const { id } of [active, archived]) {
      expect(await deleteArea(id)).toEqual({ ok: true });
      expect(await getArea(id)).toBeNull();
    }
  });

  it.each([
    [2, 0],
    [0, 1],
    [1, 3],
  ])(
    "refuses an area used by %i tasks and %i notes; nothing changes",
    async (tasks, notes) => {
      const { id } = await create("Usata");
      await use(id, tasks, notes);
      const before = await rows();

      expect(await deleteArea(id)).toEqual({
        ok: false,
        reason: "in_use",
      });
      expect(await rows()).toEqual(before);
    },
  );

  it("says that there is no such area", async () => {
    expect(await deleteArea(NO_ONE)).toEqual({
      ok: false,
      reason: "not_found",
    });
    const { id } = await create("Una volta");
    await deleteArea(id);
    expect(await deleteArea(id)).toEqual({ ok: false, reason: "not_found" });
  });

  it.each([["another user"], ["the owner without the second factor (aal1)"]])(
    "deletes nothing for %s: no such area",
    async (who) => {
      const { id } = await create("Mia");
      const before = await rows();
      session = who === "another user" ? other : ownerAal1;
      expect(await deleteArea(id)).toEqual({ ok: false, reason: "not_found" });
      expect(await rows()).toEqual(before);
    },
  );

  it("throws on a failure, without quoting the row", async () => {
    await expect(deleteArea("not-a-uuid")).rejects.toThrow(
      "[db] areas.delete failed (22P02)",
    );
  });
});

describe("create and read", () => {
  it("creates an area as it is given, last of the list", async () => {
    await create("Prima");
    const fields = { emoji: "✈️", color: "teal" } as const;
    const area = await create("Viaggi", fields);
    expect(area).toMatchObject({ name: "Viaggi", ...fields, archived: false });
    expect(await getArea(area.id)).toEqual(area);
    expect(await order()).toEqual(["Prima", "Viaggi"]);
  });

  it("puts nothing in place of an empty emoji or color", async () => {
    expect(await create("Viaggi")).toMatchObject({ emoji: null, color: null });
  });

  it("lets two areas have the same color", async () => {
    await create("Prima", { color: "teal" });
    expect((await create("Seconda", { color: "teal" })).color).toBe("teal");
  });

  it("goes after the archived ones too", async () => {
    const old = await create("Vecchia");
    await setAreaArchived(old.id, true);
    await create("Nuova");
    expect(await sortOrder("Nuova")).toBeGreaterThan(
      await sortOrder("Vecchia"),
    );
  });

  it("lists the active areas, then the archived ones", async () => {
    const first = await create("Prima");
    await create("Seconda");
    await setAreaArchived(first.id, true);
    const names = (await listAreas()).map(({ name }) => name);
    expect(names.indexOf("Seconda")).toBe(0);
    expect(names).toContain("Prima");
  });

  it("gives null for an id that does not exist", async () => {
    expect(await getArea(NO_ONE)).toBeNull();
  });

  it("throws on what the schema should have stopped, without quoting the row", async () => {
    await expect(createArea(input("  "))).rejects.toThrow(
      /^\[db\] areas\.create failed \(23514\)$/,
    );
  });
});

describe("a name in use", () => {
  const taken = (archived: { id: string; name: string } | null) => ({
    ok: false,
    reason: "name_taken",
    archived,
  });

  it("by an active area is refused, and nothing changes", async () => {
    const studio = await create("Studio");
    const { id } = await create("Lavoro");
    const before = await rows();
    expect(await createArea(input("Studio"))).toEqual(taken(null));
    expect(await updateArea(id, input("Studio"))).toEqual(taken(null));
    expect(await rows()).toEqual(before);
    expect((await getArea(studio.id))?.archived).toBe(false);
  });

  it("by an archived area is refused and gives that area, still archived", async () => {
    const { id, name } = await create('Viaggi, "lunghi" (e brevi)', {
      emoji: "✈️",
    });
    await setAreaArchived(id, true);
    const other = await create("Lavoro");
    const before = await rows();
    expect(await createArea(input(name))).toEqual(taken({ id, name }));
    expect(await updateArea(other.id, input(name))).toEqual(
      taken({ id, name }),
    );
    expect(await rows()).toEqual(before);

    // Restored, it is the same area, with what it had.
    expect(await setAreaArchived(id, false)).toBe(true);
    expect(await getArea(id)).toMatchObject({
      name,
      emoji: "✈️",
      archived: false,
    });
    expect(await createArea(input(name))).toEqual(taken(null));
  });

  it("is a matter of upper and lower case too", async () => {
    await create("Studio");
    expect((await create("studio")).name).toBe("studio");
  });

  it("is its own name: an area keeps it", async () => {
    const { id } = await create("Studio");
    expect(
      await updateArea(id, input("Studio", { color: "red" })),
    ).toMatchObject({ ok: true, area: { color: "red" } });
  });

  it("of another user is not in use", async () => {
    session = other;
    const { id } = await create("Degli altri");
    await setAreaArchived(id, true);
    session = owner;
    expect((await create("Degli altri")).archived).toBe(false);
  });
});

describe("update", () => {
  it("changes name, emoji and color; not the place, nor the archive", async () => {
    const { id, updated_at } = await create("Prima");
    await create("Seconda");
    const place = await sortOrder("Prima");
    const changes = input("Altra", { emoji: "🎓", color: "rose" });
    const result = await updateArea(id, changes);
    if (!result.ok) throw new Error(result.reason);
    expect(result.area).toMatchObject({ id, ...changes, archived: false });
    // The key of the form.
    expect(result.area.updated_at).not.toBe(updated_at);
    expect(await sortOrder("Altra")).toBe(place);
  });

  it("also of an archived area, which stays archived", async () => {
    const { id } = await create("Prima");
    await setAreaArchived(id, true);
    expect(await updateArea(id, input("Altra"))).toMatchObject({
      ok: true,
      area: { name: "Altra", archived: true },
    });
  });

  it("says that there is no such area", async () => {
    expect(await updateArea(NO_ONE, input("Altra"))).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("archive and restore", () => {
  it("only change the flag: a restored area is back in its place", async () => {
    await create("Prima");
    const { id } = await create("Seconda", { emoji: "🎓", color: "rose" });
    await create("Terza");
    expect(await isArchivedArea(id)).toBe(false);

    expect(await setAreaArchived(id, true)).toBe(true);
    expect(await isArchivedArea(id)).toBe(true);
    expect(await order()).toEqual(["Prima", "Terza"]);
    expect(await getArea(id)).toMatchObject({
      name: "Seconda",
      emoji: "🎓",
      color: "rose",
      archived: true,
    });

    expect(await setAreaArchived(id, false)).toBe(true);
    expect(await order()).toEqual(["Prima", "Seconda", "Terza"]);
  });

  it("keep that place across a move of the others", async () => {
    await create("Prima");
    const { id } = await create("Seconda");
    const third = await create("Terza");
    await setAreaArchived(id, true);
    await moveArea(third.id, "up");
    await setAreaArchived(id, false);
    expect(await order()).toEqual(["Terza", "Seconda", "Prima"]);
  });

  it("can be asked twice", async () => {
    const { id } = await create("Prima");
    for (const archived of [true, true, false, false]) {
      expect(await setAreaArchived(id, archived)).toBe(true);
      expect((await getArea(id))?.archived).toBe(archived);
    }
  });

  it("say that there is no such area", async () => {
    expect(await setAreaArchived(NO_ONE, true)).toBe(false);
    expect(await isArchivedArea(NO_ONE)).toBe(false);
    expect(await isArchivedArea(null)).toBe(false);
  });
});

describe("move", () => {
  async function createAll(...names: string[]) {
    const areas = [];
    for (const name of names) areas.push(await create(name));
    return areas;
  }

  it("takes an area up and down, and says where it is", async () => {
    const [, b] = await createAll("A", "B", "C");
    expect(await moveArea(b.id, "up")).toEqual({
      name: "B",
      position: 1,
      total: 3,
    });
    expect(await order()).toEqual(["B", "A", "C"]);
    expect(await moveArea(b.id, "down")).toMatchObject({ position: 2 });
    expect(await moveArea(b.id, "down")).toMatchObject({ position: 3 });
    expect(await order()).toEqual(["A", "C", "B"]);
  });

  it("at the end of the list writes nothing", async () => {
    const [a, b] = await createAll("A", "B");
    const before = await rows();
    expect(await moveArea(a.id, "up")).toMatchObject({ position: 1 });
    expect(await moveArea(b.id, "down")).toMatchObject({ position: 2 });
    expect(await rows()).toEqual(before);
  });

  // Something that happens between the read of a move and its first write, as another tab would do.
  // The requests of the client go through the global fetch.
  async function movingMeanwhile(
    meanwhile: () => Promise<unknown>,
    move: () => Promise<unknown>,
  ) {
    const realFetch = globalThis.fetch;
    let happened = false;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      const method = args[1]?.method ?? "GET";
      if (method !== "GET" && !happened) {
        happened = true;
        await meanwhile();
      }
      return realFetch(...args);
    });
    try {
      return await move();
    } finally {
      vi.unstubAllGlobals();
      expect(happened).toBe(true);
    }
  }

  it("writes only the place of the two areas", async () => {
    const [a, b] = await createAll("A", "B", "C");
    await updateArea(b.id, input("B", { emoji: "🎓", color: "rose" }));
    const before = await rows();
    await moveArea(a.id, "down");
    const after = await rows();

    expect(after).toHaveLength(before.length);
    const changed = after.filter(
      (row, i) => JSON.stringify(row) !== JSON.stringify(before[i]),
    );
    expect(changed.map(({ id }) => id).sort()).toEqual([a.id, b.id].sort());
    for (const row of changed) {
      const old = before.find(({ id }) => id === row.id)!;
      const { sort_order, updated_at } = old;
      expect(row.sort_order).not.toBe(sort_order);
      // Everything else is as it was: name, emoji, color, archived, owner, created_at.
      expect({ ...row, sort_order, updated_at }).toEqual(old);
    }
  });

  it("sends the number and nothing else", async () => {
    const [a] = await createAll("A", "B", "C");
    const bodies: unknown[] = [];
    const realFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      if (args[1]?.body) bodies.push(JSON.parse(String(args[1].body)));
      return realFetch(...args);
    });
    try {
      await moveArea(a.id, "down");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(bodies).toEqual([
      { sort_order: expect.any(Number) },
      { sort_order: expect.any(Number) },
    ]);
  });

  it.each(["A", "B"])(
    "does not undo what another tab saves meanwhile on %s, one of the two",
    async (name) => {
      const [a, b] = await createAll("A", "B", "C");
      const { id } = name === "A" ? a : b;
      const changes = input("Nuovo nome", { emoji: "🎓", color: "rose" });
      await movingMeanwhile(
        async () => {
          expect(await updateArea(id, changes)).toMatchObject({ ok: true });
          expect(await setAreaArchived(id, true)).toBe(true);
        },
        () => moveArea(a.id, "down"),
      );
      expect(await getArea(id)).toMatchObject({ ...changes, archived: true });
      // The move has been done all the same.
      await setAreaArchived(id, false);
      const renamed = (n: string) => (n === name ? "Nuovo nome" : n);
      expect(await order()).toEqual(["B", "A", "C"].map(renamed));
    },
  );

  it.each([
    ["is refused", () => new Response('{"code":"XX000"}', { status: 500 })],
    [
      "does not arrive",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])(
    "when the second write %s it throws; the list is whole, and the next move sets it right",
    async (_, failure) => {
      const [a, , c] = await createAll("A", "B", "C");
      const before = await rows();
      const realFetch = globalThis.fetch;
      let writes = 0;
      vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
        const write = (args[1]?.method ?? "GET") !== "GET";
        if (write && ++writes === 2) return failure();
        return realFetch(...args);
      });
      try {
        await expect(moveArea(a.id, "down")).rejects.toThrow(
          /^\[db\] areas\.move failed/,
        );
      } finally {
        vi.unstubAllGlobals();
      }
      expect(writes).toBe(2);

      // Two areas have the same number: every area is there, once, and nothing else has changed.
      const withoutPlace = (all: Awaited<ReturnType<typeof rows>>) =>
        all.map((row) => ({ ...row, sort_order: null, updated_at: null }));
      expect(withoutPlace(await rows())).toEqual(withoutPlace(before));
      expect(await order()).toEqual(["A", "B", "C"]);
      expect(await sortOrder("A")).toBe(await sortOrder("B"));

      await moveArea(a.id, "down");
      expect(await order()).toEqual(["B", "A", "C"]);
      await moveArea(c.id, "up");
      expect(await order()).toEqual(["B", "C", "A"]);
      const numbers = (await rows())
        .filter(({ archived }) => !archived)
        .map(({ sort_order }) => sort_order);
      expect(new Set(numbers).size).toBe(3);
    },
  );

  it("works among areas with the same number", async () => {
    const areas = await createAll("A", "B", "C");
    for (const { id } of areas)
      await owner.from("areas").update({ sort_order: 5 }).eq("id", id);
    expect(await order()).toEqual(["A", "B", "C"]);
    await moveArea(areas[2].id, "up");
    expect(await order()).toEqual(["A", "C", "B"]);
    await moveArea(areas[0].id, "down");
    expect(await order()).toEqual(["C", "A", "B"]);
  });

  it("two at once leave every area in the list, and the order can be set right", async () => {
    const [a, b, c] = await createAll("A", "B", "C");
    await Promise.all([moveArea(a.id, "down"), moveArea(c.id, "up")]);
    expect((await order()).sort()).toEqual(["A", "B", "C"]);
    for (let i = 0; i < 2; i++) await moveArea(b.id, "up");
    for (let i = 0; i < 2; i++) await moveArea(c.id, "down");
    expect(await order()).toEqual(["B", "A", "C"]);
  });

  it("skips the archived areas", async () => {
    const [a, b] = await createAll("A", "B", "C");
    await setAreaArchived(b.id, true);
    expect(await moveArea(a.id, "down")).toEqual({
      name: "A",
      position: 2,
      total: 2,
    });
    expect(await order()).toEqual(["C", "A"]);
  });

  it("is null for an archived area, or one that does not exist", async () => {
    const [a] = await createAll("A", "B");
    await setAreaArchived(a.id, true);
    expect(await moveArea(a.id, "down")).toBeNull();
    expect(await moveArea(NO_ONE, "down")).toBeNull();
  });
});

describe("other sessions", () => {
  it.each([["another user"], ["the owner without the second factor (aal1)"]])(
    "see and change nothing: %s",
    async (who) => {
      const { id } = await create("A");
      await create("B");
      const before = await rows();
      session = who === "another user" ? other : ownerAal1;
      expect((await listAreas()).map((area) => area.id)).not.toContain(id);
      expect(await getArea(id)).toBeNull();
      expect(await updateArea(id, input("Rubata"))).toMatchObject({
        reason: "not_found",
      });
      expect(await setAreaArchived(id, true)).toBe(false);
      expect(await isArchivedArea(id)).toBe(false);
      expect(await moveArea(id, "down")).toBeNull();
      expect(await rows()).toEqual(before);
    },
  );

  it("cannot write the place of an area, nor take it by writing it as new", async () => {
    const { id } = await create("A");
    const before = await rows();
    for (const client of [other, ownerAal1]) {
      const { data, error } = await client
        .from("areas")
        .update({ sort_order: 1 })
        .eq("id", id)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const { error } = await other
      .from("areas")
      .upsert({ id, name: "A", sort_order: 1 }, { onConflict: "id" });
    expect(error?.code).toBe("42501");
    expect(await rows()).toEqual(before);
  });

  it("cannot create: the owner without the second factor (aal1)", async () => {
    session = ownerAal1;
    await expect(createArea(input("Nuova"))).rejects.toThrow("(42501)");
  });
});
