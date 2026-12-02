import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { NewNote } from "@/lib/modules/organizzazione/notes/schema";
import type { NoteKind } from "@/lib/modules/organizzazione/notes/values";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  signedInClient,
  type DbClient,
} from "@/tests/helpers/users";

// Task 1.3: the repository of the notes against the local database. The client of the request
// (cookies) is replaced by one signed in here: RLS and triggers are the real ones.

let session: DbClient;
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => session,
}));

const {
  setNoteStatus,
  countNotesInArea,
  createNote,
  deleteNote,
  getNote,
  listNotes,
  updateNote,
} = await import("@/lib/modules/organizzazione/notes/repository");

const OWNER = "repo-notes-owner@example.invalid";
const OTHER = "repo-notes-other@example.invalid";
const NO_ONE = "00000000-0000-4000-8000-000000000000";

let owner: DbClient;
let ownerAal1: DbClient;
let other: DbClient;
let studio: string;
let lavoro: string;
let archivedArea: string;
let otherArea: string;

async function createArea(client: DbClient, name: string) {
  const { data, error } = await client
    .from("areas")
    .insert({ name })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

beforeAll(async () => {
  const user = await createTestUser(OWNER);
  owner = (await enrollTotp(user)).client;
  ownerAal1 = await signedInClient(user);
  other = (await enrollTotp(await createTestUser(OTHER))).client;
  studio = await createArea(owner, "Studio");
  lavoro = await createArea(owner, "Lavoro");
  archivedArea = await createArea(owner, "Vecchia");
  await owner
    .from("areas")
    .update({ archived: true })
    .eq("id", archivedArea)
    .throwOnError();
  otherArea = await createArea(other, "Altrui");
});

afterAll(async () => {
  await deleteUsersByEmail(OWNER);
  await deleteUsersByEmail(OTHER);
});

beforeEach(() => {
  session = owner;
});

afterEach(async () => {
  for (const client of [owner, other]) {
    const { error } = await client.from("notes").delete().neq("id", NO_ONE);
    if (error) throw error;
  }
});

const newNote = (fields: Partial<NewNote> = {}): NewNote => ({
  title: "Libro",
  body: null,
  url: null,
  area_id: null,
  ...fields,
});

async function create(fields: Partial<NewNote> = {}) {
  const result = await createNote(newNote(fields));
  if (!result.ok) throw new Error(result.reason);
  return result.note;
}

const titles = async (...filters: Parameters<typeof listNotes>) =>
  (await listNotes(...filters)).map(({ title }) => title);

describe("create and read", () => {
  it("creates a note with only the title: an active note (Appunto)", async () => {
    const note = await create();
    expect(note).toMatchObject({
      ...newNote(),
      kind: "note",
      status: "active",
    });
    expect(await getNote(note.id)).toEqual(note);
  });

  it("creates a note with every field, the text as it was written", async () => {
    const fields = newNote({
      body: "# Titolo\n\n  <b>html</b> **grassetto**  \n",
      url: "https://example.com/a?b=c#d",
      area_id: studio,
    });
    expect(await create(fields)).toMatchObject(fields);
  });

  it.each(["idea", "resource", "note"] as const)(
    "creates a note of kind %s, always active",
    async (kind) => {
      const result = await createNote({ ...newNote(), kind });
      expect(result.ok && [result.note.kind, result.note.status]).toEqual([
        kind,
        "active",
      ]);
    },
  );

  it("gives null for an id that does not exist", async () => {
    expect(await getNote(NO_ONE)).toBeNull();
  });

  it.each([["of someone else"], ["that does not exist"]])(
    "refuses an area %s",
    async (which) => {
      const area_id = which === "of someone else" ? otherArea : NO_ONE;
      expect(await createNote(newNote({ area_id }))).toEqual({
        ok: false,
        reason: "unknown_area",
      });
      expect(await listNotes()).toEqual([]);
    },
  );

  it.each([{ title: "  " }, { url: "javascript:alert(1)" }])(
    "throws on what the schema should have stopped (%j), without quoting the row",
    async (fields) => {
      const failure = createNote(newNote({ body: "secret", ...fields }));
      await expect(failure).rejects.toThrow(
        /^\[db\] notes\.create failed \(23514\)$/,
      );
    },
  );
});

describe("update", () => {
  it("changes every field, updated_at included (the key of the form)", async () => {
    const { id, updated_at } = await create({ area_id: studio });
    const changes = {
      ...newNote({ title: "Film", body: "Testo", url: "http://example.com" }),
      kind: "resource" as const,
      status: "archived" as const,
    };
    const result = await updateNote(id, changes);
    if (!result.ok) throw new Error(result.reason);
    expect(result.note).toMatchObject({ id, ...changes });
    expect(result.note.updated_at).not.toBe(updated_at);
    expect(await getNote(id)).toEqual(result.note);
  });

  it("refuses an unknown area and changes nothing", async () => {
    const note = await create({ area_id: studio });
    expect(
      await updateNote(note.id, {
        ...newNote({ title: "Altro", area_id: otherArea }),
        kind: "note",
        status: "archived",
      }),
    ).toEqual({ ok: false, reason: "unknown_area" });
    expect(await getNote(note.id)).toEqual(note);
  });

  it("says that a note is gone", async () => {
    expect(
      await updateNote(NO_ONE, {
        ...newNote(),
        kind: "note",
        status: "active",
      }),
    ).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("status", () => {
  it("archives, and leaves alone what is already archived", async () => {
    const { id } = await create();
    await setNoteStatus(id, "archived");
    const archived = await getNote(id);
    expect(archived?.status).toBe("archived");
    await setNoteStatus(id, "archived");
    expect(await getNote(id)).toEqual(archived);
  });

  it("does nothing for a note that is gone", async () => {
    await expect(setNoteStatus(NO_ONE, "archived")).resolves.toBeUndefined();
  });

  it("is undone by the status", async () => {
    const { id } = await create();
    await setNoteStatus(id, "archived");
    await updateNote(id, { ...newNote(), kind: "note", status: "active" });
    expect(await titles()).toEqual(["Libro"]);
  });

  it("goes to archived and back, touching nothing else", async () => {
    const { id } = await create({ body: "testo", url: "https://example.com" });
    const before = await getNote(id);
    for (const status of ["archived", "active"] as const) {
      await setNoteStatus(id, status);
      const after = await getNote(id);
      expect(after).toEqual({
        ...before,
        status,
        updated_at: after?.updated_at,
      });
    }
  });
});

describe("delete", () => {
  it("deletes one note, once", async () => {
    const { id } = await create();
    await create({ title: "Resta" });
    expect(await deleteNote(id)).toBe(true);
    expect(await deleteNote(id)).toBe(false);
    expect(await titles()).toEqual(["Resta"]);
  });
});

// Task 1.10: what the areas say when one of them cannot be deleted.
describe("countNotesInArea", () => {
  it("counts the notes of an area, archived ones included, only the user's", async () => {
    await create({ area_id: studio });
    const old = await create({ area_id: studio });
    await setNoteStatus(old.id, "archived");
    await create({ area_id: lavoro });
    expect(await countNotesInArea(studio)).toBe(2);
    expect(await countNotesInArea(archivedArea)).toBe(0);

    session = other;
    expect(await countNotesInArea(studio)).toBe(0);
    session = ownerAal1;
    expect(await countNotesInArea(studio)).toBe(0);
  });
});

describe("list", () => {
  it("has the last changed first, without the text of the notes", async () => {
    const first = await create({ title: "prima", body: "testo" });
    await create({ title: "seconda" });
    expect(await titles()).toEqual(["seconda", "prima"]);

    await updateNote(first.id, {
      ...newNote({ title: "prima" }),
      kind: "note",
      status: "active",
    });
    const notes = await listNotes();
    expect(notes.map(({ title }) => title)).toEqual(["prima", "seconda"]);
    expect(notes[0]).not.toHaveProperty("body");
  });

  it("hides the archived notes unless asked for", async () => {
    await create({ title: "attiva" });
    const archived = await create({ title: "archiviata" });
    await setNoteStatus(archived.id, "archived");

    expect(await titles()).toEqual(["attiva"]);
    expect(await titles({ status: "active" })).toEqual(["attiva"]);
    expect(await titles({ status: "archived" })).toEqual(["archiviata"]);
    expect(await titles({ status: "all" })).toEqual(["archiviata", "attiva"]);
  });

  it("filters by kind, together with area and status", async () => {
    const make = async (
      title: string,
      kind: NoteKind,
      area_id = null as string | null,
    ) => {
      const result = await createNote({ ...newNote({ title, area_id }), kind });
      if (!result.ok) throw new Error(result.reason);
      return result.note;
    };
    await make("idea", "idea");
    await make("risorsa", "resource");
    await make("risorsa di studio", "resource", studio);
    const old = await make("risorsa vecchia", "resource");
    await setNoteStatus(old.id, "archived");
    await make("appunto", "note");

    expect(await titles({ kind: "idea" })).toEqual(["idea"]);
    expect(await titles({ kind: "resource" })).toEqual([
      "risorsa di studio",
      "risorsa",
    ]);
    expect(await titles({ kind: "resource", area: studio })).toEqual([
      "risorsa di studio",
    ]);
    expect(await titles({ kind: "resource", status: "archived" })).toEqual([
      "risorsa vecchia",
    ]);
    expect(await titles({ kind: "note" })).toEqual(["appunto"]);
  });

  it("filters by area, also by its absence, together with the status", async () => {
    await create({ title: "studio", area_id: studio });
    const old = await create({ title: "studio, vecchia", area_id: studio });
    await setNoteStatus(old.id, "archived");
    await create({ title: "lavoro", area_id: lavoro });
    await create({ title: "senza area" });

    expect(await titles({ area: studio })).toEqual(["studio"]);
    expect(await titles({ area: "none" })).toEqual(["senza area"]);
    expect(await titles({ area: NO_ONE })).toEqual([]);
    expect(await titles({ area: studio, status: "archived" })).toEqual([
      "studio, vecchia",
    ]);
    expect(await titles({ area: lavoro, status: "archived" })).toEqual([]);
  });
});

describe("an archived area", () => {
  const refusal = { ok: false, reason: "archived_area" };
  const changes = (area_id: string | null) => ({
    ...newNote({ title: "Cambiata", area_id }),
    kind: "idea" as const,
    status: "active" as const,
  });

  it("cannot be given to a new note", async () => {
    expect(await createNote(newNote({ area_id: archivedArea }))).toEqual(
      refusal,
    );
    expect(await listNotes({ status: "all" })).toEqual([]);
  });

  it("cannot be given to a note without area, or with another one", async () => {
    for (const area_id of [null, studio]) {
      const note = await create({ area_id });
      expect(await updateNote(note.id, changes(archivedArea))).toEqual(refusal);
      expect(await getNote(note.id)).toEqual(note);
    }
  });

  it("is kept by the note that already has it, which can also leave it", async () => {
    // Around the repository: the note had its area before the area was archived.
    const { data } = await owner
      .from("notes")
      .insert(newNote({ area_id: archivedArea }))
      .select("id")
      .single()
      .throwOnError();
    const { id } = data;
    expect(await updateNote(id, changes(archivedArea))).toMatchObject({
      ok: true,
      note: changes(archivedArea),
    });
    await setNoteStatus(id, "archived");
    expect(await getNote(id)).toMatchObject({
      status: "archived",
      area_id: archivedArea,
    });
    expect(await updateNote(id, changes(lavoro))).toMatchObject({ ok: true });
    // Once left, it cannot be taken back.
    expect(await updateNote(id, changes(archivedArea))).toEqual(refusal);
  });

  it("says that the note is gone, not that the area is archived", async () => {
    expect(await updateNote(NO_ONE, changes(archivedArea))).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("other sessions", () => {
  it("see and change nothing: another user", async () => {
    const note = await create();
    session = other;
    expect(await listNotes({ status: "all" })).toEqual([]);
    expect(await getNote(note.id)).toBeNull();
    expect(
      await updateNote(note.id, {
        ...newNote(),
        kind: "note",
        status: "archived",
      }),
    ).toMatchObject({ reason: "not_found" });
    await setNoteStatus(note.id, "archived");
    expect(await deleteNote(note.id)).toBe(false);
    session = owner;
    expect(await getNote(note.id)).toEqual(note);
  });

  it("see and change nothing: the owner without the second factor (aal1)", async () => {
    const note = await create();
    session = ownerAal1;
    expect(await listNotes({ status: "all" })).toEqual([]);
    expect(await getNote(note.id)).toBeNull();
    await expect(createNote(newNote())).rejects.toThrow("(42501)");
    expect(
      await updateNote(note.id, {
        ...newNote(),
        kind: "note",
        status: "archived",
      }),
    ).toMatchObject({ reason: "not_found" });
    await setNoteStatus(note.id, "archived");
    expect(await deleteNote(note.id)).toBe(false);
    session = owner;
    expect(await getNote(note.id)).toEqual(note);
  });
});
