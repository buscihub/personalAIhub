import { randomUUID } from "node:crypto";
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
import type { NewTask } from "@/lib/modules/organizzazione/tasks/schema";
import {
  adminClient,
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  signedInClient,
  type DbClient,
} from "@/tests/helpers/users";

// Tasks 1.4 and 1.9: the repository of the Inbox against the local database. The client of the request
// (cookies) is replaced by one signed in here: RLS, triggers and functions are the real ones.

let session: DbClient;
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => session,
}));

const {
  captureItem,
  countPendingItems,
  deleteDiscardedItem,
  discardItem,
  getPendingItem,
  isFromInbox,
  listDiscardedItems,
  listPendingItems,
  restoreItem,
  returnNoteToInbox,
  returnTaskToInbox,
  sortItemToNote,
  sortItemToTask,
  updateItemText,
} = await import("@/lib/modules/organizzazione/inbox/repository");

const OWNER = "repo-inbox-owner@example.invalid";
const OTHER = "repo-inbox-other@example.invalid";
const NO_ONE = "00000000-0000-4000-8000-000000000000";

let ownerId: string;
let otherId: string;
let owner: DbClient;
let ownerAal1: DbClient;
let other: DbClient;
let studio: string;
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
  const otherUser = await createTestUser(OTHER);
  other = (await enrollTotp(otherUser)).client;
  [ownerId, otherId] = [user.id, otherUser.id];
  studio = await createArea(owner, "Studio");
  archivedArea = await createArea(owner, "Vecchia");
  await owner
    .from("areas")
    .update({ archived: true })
    .eq("id", archivedArea)
    .throwOnError();
  otherArea = await createArea(other, "Altrui");
}, 30_000);

afterAll(async () => {
  await deleteUsersByEmail(OWNER);
  await deleteUsersByEmail(OTHER);
});

beforeEach(() => {
  session = owner;
});

// Not as the users: an item that was not discarded, they cannot delete (§3.4).
afterEach(async () => {
  for (const table of ["inbox_items", "tasks", "notes"] as const)
    await adminClient()
      .from(table)
      .delete()
      .in("user_id", [ownerId, otherId])
      .throwOnError();
});

async function capture(text = "Latte") {
  const id = randomUUID();
  await captureItem({ id, text });
  return id;
}

const task = (fields: Partial<NewTask> = {}): NewTask => ({
  title: "Comprare il latte",
  notes: null,
  priority: null,
  due_date: null,
  area_id: null,
  ...fields,
});
const note = (fields: Partial<NewNote> = {}): NewNote => ({
  title: "Lista della spesa",
  body: null,
  url: null,
  area_id: null,
  ...fields,
});

const texts = (items: { text: string }[]) => items.map(({ text }) => text);
const pending = async () => texts(await listPendingItems());
const discarded = async () => texts(await listDiscardedItems());

// Every row of the owner, also those no list shows.
async function allItems() {
  const { data, error } = await owner
    .from("inbox_items")
    .select("id, text, result_type")
    .order("created_at");
  if (error) throw error;
  return data;
}
async function count(table: "tasks" | "notes") {
  const { data, error } = await owner.from(table).select("id");
  if (error) throw error;
  return data.length;
}

describe("capture", () => {
  it("saves the text as it is, under the id it was given", async () => {
    const id = await capture("Latte\n\n  e <b>pane</b> 🥖");
    expect(await getPendingItem(id)).toMatchObject({
      id,
      text: "Latte\n\n  e <b>pane</b> 🥖",
    });
  });

  it("lists what is to be sorted, last captured first", async () => {
    await capture("primo");
    await capture("secondo");
    expect(await pending()).toEqual(["secondo", "primo"]);
  });

  it("counts what is to be sorted, not what was sorted or discarded", async () => {
    expect(await countPendingItems()).toBe(0);
    await sortItemToTask(await capture("task"), task());
    await sortItemToNote(await capture("nota"), note());
    const thrown = await capture("scartata");
    await discardItem(thrown);
    expect(await countPendingItems()).toBe(0);

    await capture("primo");
    await capture("secondo");
    expect(await countPendingItems()).toBe(2);
    await restoreItem(thrown);
    expect(await countPendingItems()).toBe(3);
  });

  it("throws on what the schema should have stopped, without quoting the text", async () => {
    await expect(
      captureItem({ id: randomUUID(), text: " \n " }),
    ).rejects.toThrow(/^\[db\] inbox\.insert failed \(23514\)$/);
  });

  describe("again, with the same id", () => {
    it("makes no second item", async () => {
      const id = await capture("Latte");
      await captureItem({ id, text: "Latte" });
      expect(await allItems()).toEqual([
        { id, text: "Latte", result_type: null },
      ]);
    });

    it("another text while it is to be sorted: a new item, the old one untouched", async () => {
      const id = await capture("Latte");
      const before = await getPendingItem(id);
      await captureItem({ id, text: "Latte e pane" });
      expect(await getPendingItem(id)).toEqual(before);
      expect(await pending()).toEqual(["Latte e pane", "Latte"]);
    });

    it("the answer gets lost, then the item is corrected in the list: the correction stays", async () => {
      const id = await capture("Late");
      await updateItemText(id, "Latte");
      for (let time = 0; time < 3; time++)
        await captureItem({ id, text: "Late" });
      // The old text is there too, once: what was sent is never thrown away.
      expect(texts(await allItems())).toEqual(["Latte", "Late"]);
      expect((await getPendingItem(id))?.text).toBe("Latte");

      // That item corrected as well: it had this text, so it was saved.
      const { id: second } = (await allItems())[1];
      await updateItemText(second, "Latte intero");
      await captureItem({ id, text: "Late" });
      expect(texts(await allItems())).toEqual(["Latte", "Latte intero"]);
    });

    it("each text has its item, whatever the order they are repeated in", async () => {
      const id = await capture("Latte");
      for (const text of ["Pane", "Uova", "Pane", "Latte", "Uova"])
        await captureItem({ id, text });
      expect(texts(await allItems())).toEqual(["Latte", "Pane", "Uova"]);
    });

    it("the same text under two ids is two items, also the second ones", async () => {
      for (const id of [await capture("Latte"), await capture("Latte")])
        await captureItem({ id, text: "Pane" });
      expect(await pending()).toEqual(["Pane", "Pane", "Latte", "Latte"]);
    });

    it("the id is the same in capitals", async () => {
      const id = await capture("Latte");
      for (const text of ["Latte", "Pane", "Pane"])
        await captureItem({ id: id.toUpperCase(), text });
      await captureItem({ id, text: "Pane" });
      expect(texts(await allItems())).toEqual(["Latte", "Pane"]);
    });

    it("the new item has a valid uuid (version 8), that is handled like any other", async () => {
      const id = await capture("Latte");
      await captureItem({ id, text: "Pane" });
      const second = (await allItems())[1].id;
      expect(second).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(await sortItemToTask(second, task())).toMatchObject({ ok: true });
    });

    it("two texts that arrive together are two items, each once", async () => {
      for (let round = 0; round < 5; round++) {
        const id = randomUUID();
        const [one, two] = [`Latte ${round}`, `Pane ${round}`];
        await Promise.all(
          [one, two, one, two, two, one].map((text) =>
            captureItem({ id, text }),
          ),
        );
        // And again: nothing is added.
        for (const text of [one, two]) await captureItem({ id, text });
        expect(
          (await pending()).filter((text) => text.endsWith(` ${round}`)).sort(),
        ).toEqual([one, two]);
      }
    });

    it("makes one item even if the two arrive together", async () => {
      const id = randomUUID();
      await Promise.all(
        Array.from({ length: 5 }, () => captureItem({ id, text: "Latte" })),
      );
      expect(await pending()).toEqual(["Latte"]);
    });

    // Every way an item can have been dealt with.
    const ends = [
      [
        "task",
        async (id: string) => void (await sortItemToTask(id, task())),
      ] as const,
      [
        "note",
        async (id: string) => void (await sortItemToNote(id, note())),
      ] as const,
      ["discarded", discardItem] as const,
    ];

    it.each(ends)("%s, same text: it had been saved", async (end, run) => {
      const id = await capture("Latte");
      await run(id);
      await captureItem({ id, text: "Latte" });
      expect(await allItems()).toEqual([
        { id, text: "Latte", result_type: end },
      ]);
    });

    it.each(ends)(
      "%s, another text: a new item, the old one untouched",
      async (end, run) => {
        const id = await capture("Latte");
        await run(id);
        await captureItem({ id, text: "Pane" });
        const items = await allItems();
        expect(items).toEqual([
          { id, text: "Latte", result_type: end },
          { id: expect.any(String), text: "Pane", result_type: null },
        ]);
        expect(items[1].id).not.toBe(id);
      },
    );

    it.each(ends)(
      "%s, another text many times: one new item, whatever becomes of it",
      async (end, run) => {
        const id = await capture("Latte");
        await run(id);
        const again = () => captureItem({ id, text: "Pane" });
        for (let time = 0; time < 4; time++) await again();
        await Promise.all([again(), again(), again()]);
        expect(texts(await allItems())).toEqual(["Latte", "Pane"]);

        await run((await allItems())[1].id);
        await again();
        expect(
          (await allItems()).map(({ text, result_type }) => [
            text,
            result_type,
          ]),
        ).toEqual([
          ["Latte", end],
          ["Pane", end],
        ]);
      },
    );

    it("saves it again if it had been deleted", async () => {
      const id = await capture("Latte");
      await discardItem(id);
      await deleteDiscardedItem(id);
      await captureItem({ id, text: "Latte" });
      expect(await pending()).toEqual(["Latte"]);
    });

    it("saves it under another id if that one belongs to someone else, once", async () => {
      session = other;
      const id = await capture("Altrui");
      session = owner;
      for (let time = 0; time < 3; time++)
        await captureItem({ id, text: "Mia" });
      // The same text as theirs: it is not "already saved", they are not mine.
      await captureItem({ id, text: "Altrui" });
      expect(await pending()).toEqual(["Altrui", "Mia"]);
      session = other;
      expect(await pending()).toEqual(["Altrui"]);
    });

    it("saves it even if the second id belongs to someone else too", async () => {
      // The id the text gets, found by letting it be given.
      const id = await capture("Latte");
      await captureItem({ id, text: "Pane" });
      const second = (await allItems())[1].id;
      await adminClient()
        .from("inbox_items")
        .update({ user_id: otherId })
        .in("id", [id, second])
        .throwOnError();

      await captureItem({ id, text: "Pane" });
      expect(await pending()).toEqual(["Pane"]);
      session = other;
      expect(await pending()).toEqual(["Pane", "Latte"]);
    });
  });
});

describe("text", () => {
  it("can be corrected while the item is to be sorted", async () => {
    const id = await capture("Late");
    const before = await getPendingItem(id);
    expect(await updateItemText(id, "Latte")).toBe(true);
    const after = await getPendingItem(id);
    expect(after?.text).toBe("Latte");
    // The key of the form.
    expect(after?.updated_at).not.toBe(before?.updated_at);
  });

  it("cannot once it is discarded, sorted or gone", async () => {
    const first = await capture();
    await discardItem(first);
    const second = await capture();
    await sortItemToTask(second, task());
    for (const id of [first, second, NO_ONE])
      expect(await updateItemText(id, "Cambiato")).toBe(false);
    expect(texts(await allItems())).toEqual(["Latte", "Latte"]);
  });
});

describe("discard, restore, delete", () => {
  it("goes to the discarded ones and comes back", async () => {
    const id = await capture();
    await discardItem(id);
    expect(await pending()).toEqual([]);
    expect(await discarded()).toEqual(["Latte"]);
    expect(await getPendingItem(id)).toBeNull();

    await restoreItem(id);
    expect(await pending()).toEqual(["Latte"]);
    expect(await discarded()).toEqual([]);
  });

  it("lists the last discarded first, at the instant of the database", async () => {
    const first = await capture("primo");
    const second = await capture("secondo");
    await discardItem(second);
    await discardItem(first);
    expect(await discarded()).toEqual(["primo", "secondo"]);

    const { data } = await owner
      .from("inbox_items")
      .select("processed_at, updated_at")
      .eq("id", first)
      .single();
    expect(data!.processed_at).toBe(data!.updated_at);
  });

  it("deletes a discarded item, once", async () => {
    const id = await capture();
    await discardItem(id);
    expect(await deleteDiscardedItem(id)).toBe(true);
    expect(await deleteDiscardedItem(id)).toBe(false);
    expect(await allItems()).toEqual([]);
  });

  it("does not delete an item that is to be sorted, nor a sorted one", async () => {
    const waiting = await capture();
    const sorted = await capture();
    await sortItemToNote(sorted, note());
    expect(await deleteDiscardedItem(waiting)).toBe(false);
    expect(await deleteDiscardedItem(sorted)).toBe(false);
    expect(await allItems()).toHaveLength(2);
  });

  it("leaves a sorted item as it is: no discard, no restore", async () => {
    const id = await capture();
    await sortItemToTask(id, task());
    await discardItem(id);
    await restoreItem(id);
    expect(await allItems()).toEqual([
      { id, text: "Latte", result_type: "task" },
    ]);
    expect(await count("tasks")).toBe(1);
  });

  it("does nothing for an item that is gone", async () => {
    await expect(discardItem(NO_ONE)).resolves.toBeUndefined();
    await expect(restoreItem(NO_ONE)).resolves.toBeUndefined();
  });
});

describe("sorting", () => {
  it("makes a task with every field", async () => {
    const id = await capture();
    const fields = task({
      notes: "Intero",
      priority: "high",
      due_date: "2026-12-31",
      area_id: studio,
    });
    const result = await sortItemToTask(id, fields);
    if (!result.ok) throw new Error(result.reason);

    const { data } = await owner
      .from("tasks")
      .select("title, notes, priority, due_date, area_id")
      .eq("id", result.id)
      .single();
    expect(data).toEqual(fields);
    expect(await pending()).toEqual([]);
    expect(await discarded()).toEqual([]);
  });

  it("makes a note with every field", async () => {
    const id = await capture();
    const fields = note({
      body: "- latte",
      url: "https://example.com",
      area_id: studio,
    });
    const result = await sortItemToNote(id, fields);
    if (!result.ok) throw new Error(result.reason);

    const { data } = await owner
      .from("notes")
      .select("title, body, url, area_id")
      .eq("id", result.id)
      .single();
    expect(data).toEqual(fields);
    expect(await pending()).toEqual([]);
  });

  it("leaves the empty fields empty", async () => {
    const asTask = await sortItemToTask(await capture(), task());
    const asNote = await sortItemToNote(await capture(), note());
    if (!asTask.ok || !asNote.ok) throw new Error("refused");
    const tasks = await owner
      .from("tasks")
      .select("title, notes, priority, due_date, area_id")
      .single();
    expect(tasks.data).toEqual(task());
    const notes = await owner
      .from("notes")
      .select("title, body, url, area_id")
      .single();
    expect(notes.data).toEqual(note());
  });

  it("refuses the second time, and creates nothing more", async () => {
    const id = await capture();
    await sortItemToTask(id, task());
    const refusal = { ok: false, reason: "not_pending" };
    expect(await sortItemToTask(id, task())).toEqual(refusal);
    expect(await sortItemToNote(id, note())).toEqual(refusal);
    expect([await count("tasks"), await count("notes")]).toEqual([1, 0]);
  });

  it("creates one element for a double tap", async () => {
    const id = await capture();
    const results = await Promise.all([
      sortItemToTask(id, task()),
      sortItemToTask(id, task()),
      sortItemToNote(id, note()),
    ]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect((await count("tasks")) + (await count("notes"))).toBe(1);
  });

  it("is either sorted or discarded, never both", async () => {
    const id = await capture();
    const [result] = await Promise.all([
      sortItemToTask(id, task()),
      discardItem(id),
    ]);
    expect(await count("tasks")).toBe(result.ok ? 1 : 0);
    expect((await allItems())[0].result_type).toBe(
      result.ok ? "task" : "discarded",
    );
  });

  it.each([["of someone else"], ["that does not exist"]])(
    "refuses an area %s and leaves the item to be sorted",
    async (which) => {
      const id = await capture();
      const area_id = which === "of someone else" ? otherArea : NO_ONE;
      const refusal = { ok: false, reason: "unknown_area" };
      expect(await sortItemToTask(id, task({ area_id }))).toEqual(refusal);
      expect(await sortItemToNote(id, note({ area_id }))).toEqual(refusal);
      expect(await pending()).toEqual(["Latte"]);
      expect([await count("tasks"), await count("notes")]).toEqual([0, 0]);
    },
  );

  it("refuses an archived area and leaves the item to be sorted", async () => {
    const id = await capture();
    const refusal = { ok: false, reason: "archived_area" };
    const area_id = archivedArea;
    expect(await sortItemToTask(id, task({ area_id }))).toEqual(refusal);
    expect(await sortItemToNote(id, note({ area_id }))).toEqual(refusal);
    expect(await pending()).toEqual(["Latte"]);
    expect([await count("tasks"), await count("notes")]).toEqual([0, 0]);
  });

  it("throws on what the schema should have stopped, without quoting the text", async () => {
    const id = await capture();
    await expect(sortItemToTask(id, task({ title: " " }))).rejects.toThrow(
      /^\[db\] inbox\.sort failed \(23514\)$/,
    );
    await expect(
      sortItemToNote(id, note({ url: "javascript:alert(1)" })),
    ).rejects.toThrow(/^\[db\] inbox\.sort failed \(23514\)$/);
    expect(await pending()).toEqual(["Latte"]);
  });
});

// A new item, sorted: the id of what it became.
async function sorted(type: "task" | "note", text = "Latte") {
  const id = await capture(text);
  const result =
    type === "task"
      ? await sortItemToTask(id, task())
      : await sortItemToNote(id, note());
  if (!result.ok) throw new Error(result.reason);
  return { id, resultId: result.id };
}

describe.each([
  {
    type: "task",
    table: "tasks",
    giveBack: returnTaskToInbox,
    otherWay: returnNoteToInbox,
    end: () => owner.from("tasks").update({ status: "done" }),
    createDirectly: () =>
      owner.from("tasks").insert({ title: "Diretto" }).select("id").single(),
  },
  {
    type: "note",
    table: "notes",
    giveBack: returnNoteToInbox,
    otherWay: returnTaskToInbox,
    end: () => owner.from("notes").update({ status: "abandoned" }),
    createDirectly: () =>
      owner.from("notes").insert({ title: "Diretta" }).select("id").single(),
  },
] as const)(
  "back to the Inbox: $type",
  ({ type, table, giveBack, otherWay, end, createDirectly }) => {
    it("knows what was born from an item", async () => {
      const { resultId } = await sorted(type);
      expect(await isFromInbox(type, resultId)).toBe(true);
      expect(
        await isFromInbox(type === "task" ? "note" : "task", resultId),
      ).toBe(false);
      const { data } = await createDirectly();
      expect(await isFromInbox(type, data!.id)).toBe(false);
      expect(await isFromInbox(type, NO_ONE)).toBe(false);
    });

    it("deletes it and brings the item back with its text, once", async () => {
      const { id, resultId } = await sorted(type, "Latte\ne pane");
      expect(await giveBack(resultId)).toBe(true);
      expect(await count(table)).toBe(0);
      expect(await getPendingItem(id)).toMatchObject({ text: "Latte\ne pane" });
      expect(await isFromInbox(type, resultId)).toBe(false);
      expect(await giveBack(resultId)).toBe(false);
    });

    it("can be sorted again, also the other way, and come back again", async () => {
      const { id, resultId } = await sorted(type);
      await giveBack(resultId);
      const again =
        type === "task"
          ? await sortItemToNote(id, note())
          : await sortItemToTask(id, task());
      if (!again.ok) throw new Error(again.reason);
      expect(again.id).not.toBe(resultId);
      expect(await otherWay(again.id)).toBe(true);
      expect(await pending()).toEqual(["Latte"]);
      expect([await count("tasks"), await count("notes")]).toEqual([0, 0]);
    });

    it("refuses what ended, and what was not born from an item", async () => {
      const { resultId } = await sorted(type);
      await end().eq("id", resultId).throwOnError();
      const { data } = await createDirectly();
      for (const id of [resultId, data!.id, NO_ONE])
        expect(await giveBack(id)).toBe(false);
      expect(await otherWay(resultId)).toBe(false);
      expect(await count(table)).toBe(2);
      expect(await pending()).toEqual([]);
    });

    it.each([["another user"], ["the owner without the second factor (aal1)"]])(
      "nothing for %s",
      async (who) => {
        const { resultId } = await sorted(type);
        const before = await allItems();
        session = who === "another user" ? other : ownerAal1;
        expect(await isFromInbox(type, resultId)).toBe(false);
        expect(await giveBack(resultId)).toBe(false);
        session = owner;
        expect(await count(table)).toBe(1);
        expect(await allItems()).toEqual(before);
      },
    );

    it("throws what is not a refusal", async () => {
      await expect(giveBack("not an id")).rejects.toThrow(
        /^\[db\] inbox\.return failed \(22P02\)$/,
      );
    });
  },
);

describe("other sessions", () => {
  it.each([["another user"], ["the owner without the second factor (aal1)"]])(
    "see and change nothing: %s",
    async (who) => {
      const waiting = await capture("Da smistare");
      const thrown = await capture("Scartata");
      await discardItem(thrown);
      const before = await allItems();

      session = who === "another user" ? other : ownerAal1;
      expect(await listPendingItems()).toEqual([]);
      expect(await countPendingItems()).toBe(0);
      expect(await listDiscardedItems()).toEqual([]);
      expect(await getPendingItem(waiting)).toBeNull();
      expect(await updateItemText(waiting, "Presa")).toBe(false);
      await discardItem(waiting);
      await restoreItem(thrown);
      expect(await deleteDiscardedItem(thrown)).toBe(false);
      const refusal = { ok: false, reason: "not_pending" };
      expect(await sortItemToTask(waiting, task())).toEqual(refusal);
      expect(await sortItemToNote(waiting, note())).toEqual(refusal);

      session = owner;
      expect(await allItems()).toEqual(before);
      expect([await count("tasks"), await count("notes")]).toEqual([0, 0]);
    },
  );

  it("capture nothing without the second factor (aal1)", async () => {
    session = ownerAal1;
    await expect(capture()).rejects.toThrow("(42501)");
    session = owner;
    expect(await allItems()).toEqual([]);
  });
});
