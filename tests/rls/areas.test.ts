import { readFileSync, readdirSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AREA_COLORS } from "@/lib/core/area-colors";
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
    // On the second user's areas: the starting areas tests read all the areas of the owner.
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

// The 7 areas are written twice: in the migrations, for the users that exist when they are applied,
// and in default_areas.sql, for the users created later. An applied migration cannot change, so
// the two texts differ: what must stay equal is the result.
describe("starting areas", () => {
  const STARTING_AREAS = [
    "1|Studio|📚|blue|f",
    "2|Palestra/Sport|🏋️|green|f",
    "3|Progetti|💡|amber|f",
    "4|Lavoro|👨🏻‍💻|indigo|f",
    "5|Faccende|🧾|slate|f",
    "6|Vita personale|❤️|rose|f",
    "7|Tempo libero|🎮|violet|f",
  ];

  const MIGRATIONS = "supabase/migrations";
  // Every statement on the rows of `areas`, in the order the migrations apply them: the schema is
  // already there, only the data is replayed. Migrations to come are included.
  const migrationStatements = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap((file) => {
      const sql = readFileSync(`${MIGRATIONS}/${file}`, "utf8");
      return (
        sql.match(/^(?:insert into|update) public\.areas\b[^;]*;$/gm) ?? []
      );
    });
  const fromMigrations = migrationStatements.join("\n");
  const fromDefaults = readFileSync("supabase/default_areas.sql", "utf8");

  // The owner's areas after some SQL. Always rolled back: the local users keep theirs as they are.
  const areasAfter = (...sql: string[]) =>
    localSql(`
      begin;
      ${sql.join("\n")}
      select sort_order, name, emoji, color, archived from public.areas
      where user_id = '${owner.id}' and name <> 'Owner area'
      order by sort_order;
      rollback;
    `);

  it("come from two statements: areas_tasks inserts, area_colors colors", () => {
    expect(
      migrationStatements.map((sql) => sql.slice(0, sql.indexOf(" "))),
    ).toEqual(["insert", "update"]);
  });

  it("are the same 7 from the migrations and from default_areas.sql", () => {
    expect(areasAfter(fromMigrations)).toEqual(STARTING_AREAS);
    expect(areasAfter(fromDefaults)).toEqual(STARTING_AREAS);
  });

  it("stay the same when either is run twice, or one after the other", () => {
    for (const sql of [
      [fromDefaults, fromDefaults],
      [fromMigrations, fromMigrations],
      [fromMigrations, fromDefaults],
      [fromDefaults, fromMigrations],
    ])
      expect(areasAfter(...sql)).toEqual(STARTING_AREAS);
  });

  it("have the first seven colors of the palette, in order", () => {
    for (const sql of [fromMigrations, fromDefaults])
      expect(areasAfter(sql).map((row) => row.split("|")[3])).toEqual(
        AREA_COLORS.slice(0, 7),
      );
  });

  it("never overwrite an area of the user: emoji, color, order", () => {
    const mine = `insert into public.areas (user_id, name, emoji, color, sort_order)
      values ('${owner.id}', 'Studio', '🎓', 'teal', 99);`;
    for (const sql of [fromDefaults, fromMigrations]) {
      const areas = areasAfter(mine, sql, sql);
      expect(areas).toHaveLength(7);
      expect(areas.at(-1)).toBe("99|Studio|🎓|teal|f");
    }
  });

  it("are colored by name, only where the color is empty", () => {
    const [, colors] = migrationStatements;
    expect(
      areasAfter(
        `insert into public.areas (user_id, name, color, sort_order) values
           ('${owner.id}', 'Lavoro', null, 1),
           ('${owner.id}', 'Faccende', 'red', 2),
           ('${owner.id}', 'Mia area', null, 3);`,
        colors,
      ),
    ).toEqual(["1|Lavoro||indigo|f", "2|Faccende||red|f", "3|Mia area|||f"]);
  });

  it("default_areas.sql leaves an existing area without emoji and color as it is", () => {
    expect(
      areasAfter(
        `insert into public.areas (user_id, name, sort_order)
         values ('${owner.id}', 'Lavoro', 99);`,
        fromDefaults,
      ).at(-1),
    ).toBe("99|Lavoro|||f");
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
