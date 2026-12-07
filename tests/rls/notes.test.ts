import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Constants, type TablesInsert } from "@/lib/db/database.types";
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

// Task 1.3 (design doc §3.4): who can see and write `notes`, and what the database guarantees.

const OWNER_EMAIL = "rls-notes-owner@example.invalid";
const OTHER_EMAIL = "rls-notes-other@example.invalid";

let owner: TestUser;
let other: TestUser;
let ownerAal2: DbClient;
let ownerAal1: DbClient;
let otherAal2: DbClient;
let ownerAreaId: string;
let otherAreaId: string;
let noteId: string;

async function createArea(client: DbClient): Promise<string> {
  const { data, error } = await client
    .from("areas")
    .insert({ name: "Area" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function createNote(note: TablesInsert<"notes">) {
  const { data, error } = await ownerAal2
    .from("notes")
    .insert(note)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function updateNote(id: string, changes: Partial<TablesInsert<"notes">>) {
  const { data, error } = await ownerAal2
    .from("notes")
    .update(changes)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// The row as the owner sees it: proves that a refused operation changed nothing.
async function ownerNote() {
  const { data, error } = await ownerAal2
    .from("notes")
    .select()
    .eq("id", noteId)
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
  ownerAreaId = await createArea(ownerAal2);
  otherAreaId = await createArea(otherAal2);
}, 30_000);

afterAll(async () => {
  for (const email of [OWNER_EMAIL, OTHER_EMAIL])
    await deleteUsersByEmail(email);
});

// A fresh note for every test.
beforeEach(async () => {
  noteId = (await createNote({ title: "Owner note" })).id;
});

describe("owner with aal2", () => {
  it("creates a note from its title alone", async () => {
    expect(await ownerNote()).toMatchObject({
      user_id: owner.id,
      title: "Owner note",
      body: null,
      url: null,
      kind: "note",
      status: "active",
      area_id: null,
    });
  });

  it("creates, updates and deletes a full note in its own area", async () => {
    const note = await createNote({
      title: "Full",
      body: "# Markdown",
      url: "https://example.com/a?b=c#d",
      kind: "resource",
      status: "active",
      area_id: ownerAreaId,
    });

    const updated = await updateNote(note.id, {
      title: "Renamed",
      area_id: null,
    });
    expect(updated).toMatchObject({ title: "Renamed", area_id: null });
    expect(updated.created_at).toBe(note.created_at);
    expect(Date.parse(updated.updated_at)).toBeGreaterThan(
      Date.parse(note.updated_at),
    );

    const { data, error } = await ownerAal2
      .from("notes")
      .delete()
      .eq("id", note.id)
      .select("id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: note.id }]);
  });

  it("cannot give a note to another user, nor create one for them", async () => {
    const { error } = await ownerAal2
      .from("notes")
      .update({ user_id: other.id })
      .eq("id", noteId);
    expect(error?.code).toBe("42501");
    expect((await ownerNote()).user_id).toBe(owner.id);

    const { error: insertError } = await ownerAal2
      .from("notes")
      .insert({ title: "Planted", user_id: other.id });
    expect(insertError?.code).toBe("42501");
  });

  it("cannot use another user's area", async () => {
    const { error } = await ownerAal2
      .from("notes")
      .insert({ title: "Wrong area", area_id: otherAreaId });
    expect(error?.code).toBe("23503");

    const { error: updateError } = await ownerAal2
      .from("notes")
      .update({ area_id: otherAreaId })
      .eq("id", noteId);
    expect(updateError?.code).toBe("23503");
  });

  it.each(["", "   ", "\t\n"])("refuses the blank title %j", async (title) => {
    const { error } = await ownerAal2.from("notes").insert({ title });
    expect(error?.code).toBe("23514");

    const { error: updateError } = await ownerAal2
      .from("notes")
      .update({ title })
      .eq("id", noteId);
    expect(updateError?.code).toBe("23514");
  });
});

describe("url", () => {
  it.each([
    "http://example.com",
    "https://example.com/a?b=c#d",
    "HTTPS://EXAMPLE.COM",
  ])("accepts %j", async (url) => {
    expect((await updateNote(noteId, { url })).url).toBe(url);
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "javascript:alert(1)//https://example.com",
    "javascript:alert(1)\nhttps://example.com",
    "https://example.com\njavascript:alert(1)",
    "https://example.com\n",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com",
    "//example.com",
    "example.com",
    "https://",
    "https:example.com",
    "https://example.com/a b",
    "",
  ])("refuses %j", async (url) => {
    const { error } = await ownerAal2
      .from("notes")
      .insert({ title: "Link", url });
    expect(error?.code).toBe("23514");

    const { error: updateError } = await ownerAal2
      .from("notes")
      .update({ url })
      .eq("id", noteId);
    expect(updateError?.code).toBe("23514");
    expect((await ownerNote()).url).toBeNull();
  });
});

describe("status and kind", () => {
  it("sorts the status in the declared order", async () => {
    const { data: created, error } = await ownerAal2
      .from("notes")
      .insert([
        { title: "a", status: "abandoned" },
        { title: "b", status: "active" },
      ])
      .select("id");
    expect(error).toBeNull();
    const ids = created!.map(({ id }) => id);

    const byStatus = await ownerAal2
      .from("notes")
      .select("status")
      .in("id", ids)
      .order("status");
    expect(byStatus.error).toBeNull();
    expect(byStatus.data?.map(({ status }) => status)).toEqual(
      Constants.public.Enums.note_status,
    );
  });

  // Task 1.13 (ADR-0016): active or abandoned, no archive.
  it("has only active and abandoned, active by default", async () => {
    expect(
      localSql(`select unnest(enum_range(null::public.note_status));`),
    ).toEqual(["active", "abandoned"]);
    expect((await ownerNote()).status).toBe("active");

    const refused = await ownerAal2
      .from("notes")
      // @ts-expect-error: not a status of the notes any more.
      .insert({ title: "d", status: "archived" });
    expect(refused.error?.code).toBe("22P02");
  });

  it("sorts the kind in the declared order, and refuses one that is not", async () => {
    const { data: created, error } = await ownerAal2
      .from("notes")
      .insert([
        { title: "a", kind: "note" },
        { title: "b", kind: "idea" },
        { title: "c", kind: "resource" },
      ])
      .select("id");
    expect(error).toBeNull();
    const byKind = await ownerAal2
      .from("notes")
      .select("kind")
      .in(
        "id",
        created!.map(({ id }) => id),
      )
      .order("kind");
    expect(byKind.data?.map(({ kind }) => kind)).toEqual(
      Constants.public.Enums.note_kind,
    );

    const refused = await ownerAal2
      .from("notes")
      // @ts-expect-error: not a kind.
      .insert({ title: "d", kind: "in_progress" });
    expect(refused.error?.code).toBe("22P02");
  });
});

// Task 1.13 (ADR-0015, ADR-0016): the reason of an abandoned note. Only on an abandoned note,
// never blank, and cleared by the database when the note becomes active again, whoever writes the
// row. The same for every kind of note.
describe("abandon_reason", () => {
  it("is kept on an abandoned note, created or updated as such", async () => {
    const abandoned = await updateNote(noteId, {
      status: "abandoned",
      abandon_reason: "Non serve più",
    });
    expect(abandoned).toMatchObject({
      status: "abandoned",
      abandon_reason: "Non serve più",
    });

    // An import may carry its own abandoned notes.
    const created = await createNote({
      title: "Imported",
      kind: "resource",
      status: "abandoned",
      abandon_reason: "Da Notion",
    });
    expect(created.abandon_reason).toBe("Da Notion");
  });

  it("may be missing", async () => {
    const abandoned = await updateNote(noteId, { status: "abandoned" });
    expect(abandoned.abandon_reason).toBeNull();
  });

  it.each(["", "   ", "\n\t "])("cannot be blank (%j)", async (reason) => {
    const { error } = await ownerAal2
      .from("notes")
      .update({ status: "abandoned", abandon_reason: reason })
      .eq("id", noteId);
    expect(error?.code).toBe("23514");
    expect(await ownerNote()).toMatchObject({
      status: "active",
      abandon_reason: null,
    });
  });

  it("is cleared, not refused, when it comes with the active status", async () => {
    const updated = await updateNote(noteId, {
      status: "active",
      abandon_reason: "Ignored",
    });
    expect(updated.abandon_reason).toBeNull();

    const created = await createNote({
      title: "Not abandoned",
      abandon_reason: "Ignored",
    });
    expect(created).toMatchObject({ status: "active", abandon_reason: null });
  });

  it.each(Constants.public.Enums.note_kind)(
    "is cleared when an abandoned note of kind %s becomes active",
    async (kind) => {
      await updateNote(noteId, {
        kind,
        status: "abandoned",
        abandon_reason: "Reason",
      });
      const note = await updateNote(noteId, { status: "active" });
      expect(note).toMatchObject({ kind, abandon_reason: null });
    },
  );

  it("stays while the note stays abandoned", async () => {
    await updateNote(noteId, { status: "abandoned", abandon_reason: "Reason" });
    const note = await updateNote(noteId, { title: "Renamed" });
    expect(note).toMatchObject({
      status: "abandoned",
      abandon_reason: "Reason",
    });
  });

  it("is cleared for service_role too, which skips RLS but not triggers", async () => {
    await updateNote(noteId, { status: "abandoned", abandon_reason: "Reason" });
    const { data, error } = await adminClient()
      .from("notes")
      .update({ status: "active" })
      .eq("id", noteId)
      .select("status, abandon_reason")
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ status: "active", abandon_reason: null });
  });

  // The check is the guarantee behind the trigger: with triggers off (replica mode, owner only)
  // a reason on a note that is not abandoned is still refused.
  it("is refused by the check on an active note, without the trigger", () => {
    expect(() =>
      localSql(`
        set session_replication_role = replica;
        insert into public.notes (user_id, title, status, abandon_reason)
        values ('${owner.id}', 'No trigger', 'active', 'Reason');
      `),
    ).toThrow(/notes_abandon_reason_only_when_abandoned/);
    expect(
      localSql(`select count(*) from public.notes where title = 'No trigger';`),
    ).toEqual(["0"]);
  });
});

describe("privileges", () => {
  // truncate would skip RLS altogether.
  it.each([
    ["anon", []],
    ["authenticated", ["DELETE", "INSERT", "SELECT", "UPDATE"]],
    ["service_role", ["DELETE", "INSERT", "SELECT", "UPDATE"]],
  ])("of %s are only %j", (role, privileges) => {
    expect(
      localSql(
        `select privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'notes'
           and grantee = '${role}' order by 1;`,
      ),
    ).toEqual(privileges);
  });
});

describe("deleting the user", () => {
  it("deletes the notes, also those with an area", async () => {
    const email = "rls-notes-deleted@example.invalid";
    const user = await createTestUser(email);
    const { client } = await enrollTotp(user);
    const { error } = await client
      .from("notes")
      .insert({ title: "Goes away", area_id: await createArea(client) });
    expect(error).toBeNull();
    const count = () =>
      localSql(
        `select count(*) from public.notes where user_id = '${user.id}';`,
      );
    expect(count()).toEqual(["1"]);

    await deleteUsersByEmail(email);
    expect(count()).toEqual(["0"]);
  });
});

describe("another user with aal2", () => {
  it("does not see the owner's notes", async () => {
    const { data, error } = await otherAal2.from("notes").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("does not change or delete them", async () => {
    const before = await ownerNote();

    const update = await otherAal2
      .from("notes")
      .update({ title: "Stolen" })
      .eq("id", noteId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await otherAal2
      .from("notes")
      .delete()
      .eq("id", noteId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerNote()).toEqual(before);
  });
});

describe("owner with aal1 (password only)", () => {
  it("reads nothing", async () => {
    const { data, error } = await ownerAal1.from("notes").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("writes nothing", async () => {
    const before = await ownerNote();

    const { error: insertError } = await ownerAal1
      .from("notes")
      .insert({ title: "From aal1" });
    expect(insertError?.code).toBe("42501");

    const update = await ownerAal1
      .from("notes")
      .update({ title: "From aal1" })
      .eq("id", noteId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await ownerAal1
      .from("notes")
      .delete()
      .eq("id", noteId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerNote()).toEqual(before);
  });
});

describe("anon", () => {
  it("has no access at all", async () => {
    const anon = publishableClient();
    const results = [
      await anon.from("notes").select(),
      await anon.from("notes").insert({ title: "Anon", user_id: owner.id }),
      await anon.from("notes").update({ title: "Anon" }).eq("id", noteId),
      await anon.from("notes").delete().eq("id", noteId),
    ];
    expect(results.map(({ error }) => error?.code)).toEqual(
      Array(4).fill("42501"),
    );
  });
});
