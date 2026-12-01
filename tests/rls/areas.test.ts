import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { localSql } from "@/tests/helpers/local-sql";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  publishableClient,
  signedInClient,
  type DbClient,
  type TestUser,
} from "@/tests/helpers/users";

// Task 1.1 (design doc §3.4): who can see and write `areas`.

const OWNER_EMAIL = "rls-areas-owner@example.invalid";
const OTHER_EMAIL = "rls-areas-other@example.invalid";
const DELETED_EMAIL = "rls-areas-deleted@example.invalid";

let owner: TestUser;
let other: TestUser;
let ownerAal2: DbClient;
let ownerAal1: DbClient;
let otherAal2: DbClient;
let areaId: string;

async function createArea(client: DbClient, name: string): Promise<string> {
  const { data, error } = await client
    .from("areas")
    .insert({ name })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

// The row as the owner sees it: proves that a refused operation changed nothing.
async function ownerArea() {
  const { data, error } = await ownerAal2
    .from("areas")
    .select()
    .eq("id", areaId)
    .single();
  if (error) throw error;
  return data;
}

beforeAll(async () => {
  owner = await createTestUser(OWNER_EMAIL);
  other = await createTestUser(OTHER_EMAIL);
  ownerAal2 = (await enrollTotp(owner)).client;
  otherAal2 = (await enrollTotp(other)).client;
  ownerAal1 = await signedInClient(owner);
  areaId = await createArea(ownerAal2, "Owner area");
}, 30_000);

afterAll(async () => {
  for (const email of [OWNER_EMAIL, OTHER_EMAIL, DELETED_EMAIL])
    await deleteUsersByEmail(email);
});

describe("owner with aal2", () => {
  it("creates an area with its defaults and its own user_id", async () => {
    expect(await ownerArea()).toMatchObject({
      user_id: owner.id,
      name: "Owner area",
      emoji: null,
      color: null,
      sort_order: 0,
      archived: false,
    });
  });

  it("updates it, and updated_at moves forward", async () => {
    const before = await ownerArea();

    const { data, error } = await ownerAal2
      .from("areas")
      .update({ emoji: "🧪", updated_at: "2000-01-01T00:00:00Z" })
      .eq("id", areaId)
      .select()
      .single();

    expect(error).toBeNull();
    expect(data?.emoji).toBe("🧪");
    expect(data?.created_at).toBe(before.created_at);
    expect(Date.parse(data!.updated_at)).toBeGreaterThan(
      Date.parse(before.updated_at),
    );
  });

  it("cannot delete an area, only archive it", async () => {
    const { error } = await ownerAal2.from("areas").delete().eq("id", areaId);
    expect(error?.code).toBe("42501");

    const { error: archiveError } = await ownerAal2
      .from("areas")
      .update({ archived: true })
      .eq("id", areaId);
    expect(archiveError).toBeNull();
    expect((await ownerArea()).archived).toBe(true);
  });

  it("cannot give an area to another user, nor create one for them", async () => {
    const { error } = await ownerAal2
      .from("areas")
      .update({ user_id: other.id })
      .eq("id", areaId);
    expect(error?.code).toBe("42501");
    expect((await ownerArea()).user_id).toBe(owner.id);

    const { error: insertError } = await ownerAal2
      .from("areas")
      .insert({ name: "Planted", user_id: other.id });
    expect(insertError?.code).toBe("42501");
  });

  it.each(["", "   ", "\t\n"])("refuses the blank name %j", async (name) => {
    const { error } = await ownerAal2.from("areas").insert({ name });
    expect(error?.code).toBe("23514");

    const { error: updateError } = await ownerAal2
      .from("areas")
      .update({ name })
      .eq("id", areaId);
    expect(updateError?.code).toBe("23514");
  });

  it("has unique names, but two users can use the same one", async () => {
    const { error } = await ownerAal2
      .from("areas")
      .insert({ name: "Owner area" });
    expect(error?.code).toBe("23505");

    await expect(createArea(otherAal2, "Owner area")).resolves.toBeTruthy();
  });

  it("refuses to rename an area to a name already in use", async () => {
    // On the second user's areas: the default_areas.sql tests read all the areas of the owner.
    await createArea(otherAal2, "Taken name");
    const id = await createArea(otherAal2, "To rename");
    const readArea = () =>
      otherAal2.from("areas").select().eq("id", id).single().throwOnError();
    const { data: before } = await readArea();

    const { error } = await otherAal2
      .from("areas")
      .update({ name: "Taken name" })
      .eq("id", id);
    expect(error?.code).toBe("23505");

    expect((await readArea()).data).toEqual(before);
  });
});

describe("another user with aal2", () => {
  it("does not see the owner's area", async () => {
    const { data, error } = await otherAal2
      .from("areas")
      .select()
      .eq("id", areaId);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("does not change or delete it", async () => {
    const before = await ownerArea();

    const { data, error } = await otherAal2
      .from("areas")
      .update({ name: "Stolen" })
      .eq("id", areaId)
      .select();
    expect(error).toBeNull();
    expect(data).toEqual([]);

    const { error: deleteError } = await otherAal2
      .from("areas")
      .delete()
      .eq("id", areaId);
    expect(deleteError?.code).toBe("42501");

    expect(await ownerArea()).toEqual(before);
  });
});

describe("owner with aal1 (password only)", () => {
  it("reads nothing", async () => {
    const { data, error } = await ownerAal1.from("areas").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("writes nothing", async () => {
    const before = await ownerArea();

    const { error: insertError } = await ownerAal1
      .from("areas")
      .insert({ name: "From aal1" });
    expect(insertError?.code).toBe("42501");

    const { data, error } = await ownerAal1
      .from("areas")
      .update({ name: "From aal1" })
      .eq("id", areaId)
      .select();
    expect(error).toBeNull();
    expect(data).toEqual([]);

    const { error: deleteError } = await ownerAal1
      .from("areas")
      .delete()
      .eq("id", areaId);
    expect(deleteError?.code).toBe("42501");

    expect(await ownerArea()).toEqual(before);
  });
});

describe("anon", () => {
  it("has no access at all", async () => {
    const anon = publishableClient();
    const results = [
      await anon.from("areas").select(),
      await anon.from("areas").insert({ name: "Anon", user_id: owner.id }),
      await anon.from("areas").update({ name: "Anon" }).eq("id", areaId),
      await anon.from("areas").delete().eq("id", areaId),
    ];
    expect(results.map(({ error }) => error?.code)).toEqual(
      Array(4).fill("42501"),
    );
  });
});

describe("service_role", () => {
  it("cannot delete an area either, although it bypasses RLS", async () => {
    const before = await ownerArea();

    const { error } = await adminClient()
      .from("areas")
      .delete()
      .eq("id", areaId);
    expect(error?.code).toBe("42501");

    expect(await ownerArea()).toEqual(before);
  });
});

describe("default_areas.sql", () => {
  // The 7 areas are written twice (in the migration and in this file). Once the migration is
  // applied in the cloud it cannot change: if this file changes later (colors, task 1.8), this
  // test must be adapted.
  it("is the same statement as the one that closes the migration", () => {
    const areasInserts = (path: string) =>
      readFileSync(path, "utf8").match(
        /^insert into public\.areas[^;]*do nothing;$/gm,
      );
    const inMigration = areasInserts(
      "supabase/migrations/20261201130639_areas_tasks.sql",
    );

    expect(inMigration).toHaveLength(1);
    expect(areasInserts("supabase/default_areas.sql")).toEqual(inMigration);
  });

  // Same transaction, rolled back: the other local users keep their areas as they are.
  const areasAfterRunningTwice = (setup = "") => {
    const defaults = readFileSync("supabase/default_areas.sql", "utf8");
    return localSql(`
      begin;
      ${setup}
      ${defaults}
      ${defaults}
      select sort_order, name, emoji from public.areas
      where user_id = '${owner.id}' and name <> 'Owner area'
      order by sort_order;
      rollback;
    `);
  };

  it("creates the 7 areas once, in order, even when run twice", () => {
    expect(areasAfterRunningTwice()).toEqual([
      "1|Studio|📚",
      "2|Palestra/Sport|🏋️",
      "3|Progetti|💡",
      "4|Lavoro|👨🏻‍💻",
      "5|Faccende|🧾",
      "6|Vita personale|❤️",
      "7|Tempo libero|🎮",
    ]);
  });

  it("leaves an existing area as it is", () => {
    const areas = areasAfterRunningTwice(
      `insert into public.areas (user_id, name, emoji, sort_order)
       values ('${owner.id}', 'Studio', '🎓', 99);`,
    );
    expect(areas).toHaveLength(7);
    expect(areas.at(-1)).toBe("99|Studio|🎓");
  });
});

describe("deleting a user", () => {
  it("deletes their areas and tasks, tasks with an area included", async () => {
    const user = await createTestUser(DELETED_EMAIL);
    const { client } = await enrollTotp(user);
    const id = await createArea(client, "Doomed");
    const { error: taskError } = await client
      .from("tasks")
      .insert([{ title: "In an area", area_id: id }, { title: "No area" }]);
    expect(taskError).toBeNull();

    const admin = adminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    expect(error).toBeNull();

    for (const table of ["areas", "tasks"] as const) {
      const { count, error: countError } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id);
      expect(countError).toBeNull();
      expect(count).toBe(0);
    }
  });
});
