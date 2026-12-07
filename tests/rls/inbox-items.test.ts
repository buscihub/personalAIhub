import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TablesInsert, TablesUpdate } from "@/lib/db/database.types";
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

// Tasks 1.4 and 1.9 (design doc §3.3, §3.4, ADR-0011): who can see and write `inbox_items`, the three
// states of an item, the functions that sort it and those that bring it back.

const OWNER_EMAIL = "rls-inbox-owner@example.invalid";
const OTHER_EMAIL = "rls-inbox-other@example.invalid";
const NOT_PENDING = "PT409";
const NOT_RETURNABLE = "PT409";
const SORTED = "PT409";

let owner: TestUser;
let other: TestUser;
let ownerAal2: DbClient;
let ownerAal1: DbClient;
let otherAal2: DbClient;
let ownerAreaId: string;
let otherAreaId: string;
let itemId: string;

async function createArea(client: DbClient): Promise<string> {
  const { data, error } = await client
    .from("areas")
    .insert({ name: "Area" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function createItem(item: TablesInsert<"inbox_items">) {
  const { data, error } = await ownerAal2
    .from("inbox_items")
    .insert(item)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// The row as the owner sees it: proves that a refused operation changed nothing.
async function ownerItem(id = itemId) {
  const { data, error } = await ownerAal2
    .from("inbox_items")
    .select()
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

// What the sorting has created, over both tables and whoever owns it.
const created = () =>
  Number(
    localSql(
      `select (select count(*) from public.tasks) + (select count(*) from public.notes);`,
    )[0],
  );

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

// A fresh item for every test.
beforeEach(async () => {
  itemId = (await createItem({ text: "Owner item" })).id;
});

describe("owner with aal2", () => {
  it("captures an item from its text alone, to be sorted", async () => {
    expect(await ownerItem()).toMatchObject({
      user_id: owner.id,
      text: "Owner item",
      source: "web",
      processed_at: null,
      result_type: null,
      result_id: null,
    });
  });

  it("may choose the id, once", async () => {
    const id = randomUUID();
    expect((await createItem({ id, text: "Mine" })).id).toBe(id);
    const { error } = await ownerAal2
      .from("inbox_items")
      .insert({ id, text: "Again" });
    expect(error?.code).toBe("23505");
    expect((await ownerItem(id)).text).toBe("Mine");
  });

  it("updates it; updated_at moves by itself", async () => {
    const before = await ownerItem();
    const { data, error } = await ownerAal2
      .from("inbox_items")
      .update({ text: "Changed" })
      .eq("id", itemId)
      .select()
      .single();
    expect(error).toBeNull();
    expect(data).toMatchObject({
      text: "Changed",
      created_at: before.created_at,
    });
    expect(Date.parse(data!.updated_at)).toBeGreaterThan(
      Date.parse(before.updated_at),
    );
  });

  it("cannot give an item to another user, nor create one for them", async () => {
    const { error } = await ownerAal2
      .from("inbox_items")
      .update({ user_id: other.id })
      .eq("id", itemId);
    expect(error?.code).toBe("42501");
    expect((await ownerItem()).user_id).toBe(owner.id);

    const { error: insertError } = await ownerAal2
      .from("inbox_items")
      .insert({ text: "Planted", user_id: other.id });
    expect(insertError?.code).toBe("42501");
  });

  it.each(["", "   ", "\t\n"])("refuses the blank text %j", async (text) => {
    const { error } = await ownerAal2.from("inbox_items").insert({ text });
    expect(error?.code).toBe("23514");

    const { error: updateError } = await ownerAal2
      .from("inbox_items")
      .update({ text })
      .eq("id", itemId);
    expect(updateError?.code).toBe("23514");
  });
});

describe("state", () => {
  const at = "2026-12-01T10:00:00+00:00";
  const id = randomUUID();

  // Every combination of the three columns.
  const combinations = [null, at].flatMap((processed_at) =>
    [null, "task", "note", "event", "discarded", "other"].flatMap(
      (result_type) =>
        [null, id].map((result_id) => ({
          processed_at,
          result_type,
          result_id,
        })),
    ),
  );
  const allowed = [
    { processed_at: null, result_type: null, result_id: null },
    { processed_at: at, result_type: "task", result_id: id },
    { processed_at: at, result_type: "note", result_id: id },
    { processed_at: at, result_type: "event", result_id: id },
    { processed_at: at, result_type: "discarded", result_id: null },
  ];
  const isAllowed = (state: (typeof combinations)[number]) =>
    allowed.some(
      (one) =>
        one.processed_at === state.processed_at &&
        one.result_type === state.result_type &&
        one.result_id === state.result_id,
    );

  it("has 5 combinations allowed out of 24", () => {
    expect(combinations).toHaveLength(24);
    expect(combinations.filter(isAllowed)).toHaveLength(5);
  });

  it.each(combinations)(
    "processed_at $processed_at, $result_type, $result_id",
    async (state) => {
      const code = isAllowed(state) ? undefined : "23514";
      const insert = await ownerAal2
        .from("inbox_items")
        .insert({ text: "State", ...state });
      expect(insert.error?.code).toBe(code);

      const update = await ownerAal2
        .from("inbox_items")
        .update(state)
        .eq("id", itemId);
      expect(update.error?.code).toBe(code);
    },
  );
});

describe("sort_inbox_item_to_task", () => {
  it("creates the task and marks the item", async () => {
    const { data: taskId, error } = await ownerAal2.rpc(
      "sort_inbox_item_to_task",
      {
        p_item_id: itemId,
        p_title: "Chiamare",
        p_notes: "Dopo le 9",
        p_priority: "high",
        p_due_date: "2026-12-31",
        p_area_id: ownerAreaId,
      },
    );
    expect(error).toBeNull();

    const { data: task } = await ownerAal2
      .from("tasks")
      .select()
      .eq("id", taskId!)
      .single();
    expect(task).toMatchObject({
      user_id: owner.id,
      title: "Chiamare",
      notes: "Dopo le 9",
      status: "todo",
      priority: "high",
      due_date: "2026-12-31",
      area_id: ownerAreaId,
      completed_at: null,
    });
    const item = await ownerItem();
    expect(item).toMatchObject({
      text: "Owner item",
      result_type: "task",
      result_id: taskId,
    });
    // The same transaction, so the very same instant.
    expect(item.processed_at).toBe(task!.created_at);
  });

  it("needs only the title", async () => {
    const { data: taskId } = await ownerAal2.rpc("sort_inbox_item_to_task", {
      p_item_id: itemId,
      p_title: "Chiamare",
    });
    const { data } = await ownerAal2
      .from("tasks")
      .select("notes, priority, due_date, area_id")
      .eq("id", taskId!)
      .single();
    expect(data).toEqual({
      notes: null,
      priority: null,
      due_date: null,
      area_id: null,
    });
  });
});

describe("sort_inbox_item_to_note", () => {
  it("creates the note and marks the item", async () => {
    const { data: noteId, error } = await ownerAal2.rpc(
      "sort_inbox_item_to_note",
      {
        p_item_id: itemId,
        p_title: "Lista",
        p_body: "# Film",
        p_url: "https://example.com",
        p_area_id: ownerAreaId,
      },
    );
    expect(error).toBeNull();

    const { data: note } = await ownerAal2
      .from("notes")
      .select()
      .eq("id", noteId!)
      .single();
    expect(note).toMatchObject({
      user_id: owner.id,
      title: "Lista",
      body: "# Film",
      url: "https://example.com",
      kind: "note",
      status: "active",
      area_id: ownerAreaId,
    });
    expect(await ownerItem()).toMatchObject({
      result_type: "note",
      result_id: noteId,
      processed_at: note!.created_at,
    });
  });
});

// Both functions, with the smallest valid call.
const sortings = [
  {
    name: "sort_inbox_item_to_task",
    table: "tasks",
    sort: (client: DbClient, id: string, fields: { area?: string } = {}) =>
      client.rpc("sort_inbox_item_to_task", {
        p_item_id: id,
        p_title: "Sorted",
        p_area_id: fields.area,
      }),
    sortWithBlankTitle: (client: DbClient, id: string) =>
      client.rpc("sort_inbox_item_to_task", { p_item_id: id, p_title: " " }),
  },
  {
    name: "sort_inbox_item_to_note",
    table: "notes",
    sort: (client: DbClient, id: string, fields: { area?: string } = {}) =>
      client.rpc("sort_inbox_item_to_note", {
        p_item_id: id,
        p_title: "Sorted",
        p_area_id: fields.area,
      }),
    sortWithBlankTitle: (client: DbClient, id: string) =>
      client.rpc("sort_inbox_item_to_note", { p_item_id: id, p_title: " " }),
  },
] as const;

describe.each(sortings)("$name", ({ table, sort, sortWithBlankTitle }) => {
  // The call is refused, and neither a new row nor a mark is left behind.
  async function expectRefused(
    call: () => PromiseLike<{ error: { code: string } | null }>,
    code: string,
  ) {
    const before = { item: await ownerItem(), count: created() };
    expect((await call()).error?.code).toBe(code);
    expect({ item: await ownerItem(), count: created() }).toEqual(before);
  }

  it("refuses an item already sorted, the result included", async () => {
    expect((await sort(ownerAal2, itemId)).error).toBeNull();
    await expectRefused(() => sort(ownerAal2, itemId), NOT_PENDING);
  });

  it("refuses a discarded item, until it is restored", async () => {
    await ownerAal2
      .from("inbox_items")
      .update({ processed_at: "now", result_type: "discarded" })
      .eq("id", itemId);
    await expectRefused(() => sort(ownerAal2, itemId), NOT_PENDING);

    await ownerAal2
      .from("inbox_items")
      .update({ processed_at: null, result_type: null })
      .eq("id", itemId);
    expect((await sort(ownerAal2, itemId)).error).toBeNull();
  });

  it("refuses an item that does not exist", async () => {
    await expectRefused(() => sort(ownerAal2, randomUUID()), NOT_PENDING);
  });

  it("refuses another user's item", async () => {
    await expectRefused(() => sort(otherAal2, itemId), NOT_PENDING);
  });

  it("refuses the owner with aal1", async () => {
    await expectRefused(() => sort(ownerAal1, itemId), NOT_PENDING);
  });

  it("refuses anon", async () => {
    await expectRefused(() => sort(publishableClient(), itemId), "42501");
  });

  it("refuses another user's area and creates nothing", async () => {
    await expectRefused(
      () => sort(ownerAal2, itemId, { area: otherAreaId }),
      "23503",
    );
  });

  it("refuses a blank title and creates nothing", async () => {
    await expectRefused(() => sortWithBlankTitle(ownerAal2, itemId), "23514");
  });

  // The error comes after the insert, when the new row is already there.
  it("creates nothing if the item cannot be marked", async () => {
    const remove = () =>
      localSql(
        `drop trigger if exists test_refuse_mark on public.inbox_items;
         drop function if exists public.test_refuse_mark();`,
      );
    localSql(
      `create function public.test_refuse_mark() returns trigger language plpgsql as $$
       begin
         -- Proof that the insert has happened: this runs as the caller, in its transaction.
         if not exists (select 1 from public.${table} where id = new.result_id) then
           raise exception 'too early';
         end if;
         raise exception 'no' using errcode = 'PT418';
       end $$;
       create trigger test_refuse_mark before update on public.inbox_items
       for each row when (old.id = '${itemId}') execute function public.test_refuse_mark();`,
    );
    try {
      await expectRefused(() => sort(ownerAal2, itemId), "PT418");
    } finally {
      remove();
    }
    expect((await sort(ownerAal2, itemId)).error).toBeNull();
  });
});

describe("concurrent sorting", () => {
  it("creates one element, whatever the destinations", async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await createItem({ text: "Contended" });
      const before = created();
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          sortings[index % 2].sort(ownerAal2, id),
        ),
      );
      const winners = results.filter(({ error }) => !error);
      expect(winners).toHaveLength(1);
      expect(
        results.flatMap(({ error }) => (error ? [error.code] : [])),
      ).toEqual(Array(7).fill(NOT_PENDING));
      expect(created()).toBe(before + 1);
      expect((await ownerItem(id)).result_id).toBe(winners[0].data);
    }
  });
});

describe("the history of a sorted item", () => {
  it("survives the task it became", async () => {
    const { data: taskId } = await sortings[0].sort(ownerAal2, itemId);
    const { error } = await ownerAal2.from("tasks").delete().eq("id", taskId!);
    expect(error).toBeNull();
    expect(await ownerItem()).toMatchObject({
      result_type: "task",
      result_id: taskId,
    });
  });
});

// Every state an item can be in, and how it gets there from "to be sorted".
const DISCARDED = { processed_at: "now", result_type: "discarded" };
const PENDING = { processed_at: null, result_type: null, result_id: null };
const states = [
  { state: "to be sorted", reach: async () => {}, deletable: false },
  ...sortings.map(({ name, sort }) => ({
    state: `sorted (${name})`,
    reach: async (id: string) => {
      expect((await sort(ownerAal2, id)).error).toBeNull();
    },
    deletable: false,
  })),
  {
    // No function makes one until phase 3. From "to be sorted", the only state the trigger lets out.
    state: "sorted (event)",
    reach: async (id: string) => {
      const event = {
        processed_at: "now",
        result_type: "event",
        result_id: randomUUID(),
      };
      const { data } = await ownerAal2
        .from("inbox_items")
        .update(event)
        .eq("id", id)
        .select("result_type")
        .throwOnError();
      expect(data).toEqual([{ result_type: "event" }]);
    },
    deletable: false,
  },
  {
    state: "discarded",
    reach: async (id: string) => {
      await ownerAal2
        .from("inbox_items")
        .update(DISCARDED)
        .eq("id", id)
        .throwOnError();
    },
    deletable: true,
  },
];
const sortedStates = states.filter(({ state }) => state.startsWith("sorted"));
const otherStates = states.filter(({ state }) => !state.startsWith("sorted"));

describe("deletion by the owner, one state at a time", () => {
  // A deletion the policy forbids is no error, just zero rows.
  it.each(states)(
    "$state: deleted $deletable",
    async ({ reach, deletable }) => {
      await reach(itemId);
      const before = await ownerItem();
      const { data, error } = await ownerAal2
        .from("inbox_items")
        .delete()
        .eq("id", itemId)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual(deletable ? [{ id: itemId }] : []);

      if (!deletable) {
        expect(await ownerItem()).toEqual(before);
        return;
      }
      const after = localSql(
        `select id from public.inbox_items where id = '${itemId}';`,
      );
      expect(after).toEqual([]);
    },
  );

  it("without a filter, only the discarded ones go", async () => {
    const discarded = await createItem({
      text: "Discarded",
      processed_at: new Date().toISOString(),
      result_type: "discarded",
    });
    const sorted = await createItem({ text: "Sorted" });
    await sortings[0].sort(ownerAal2, sorted.id);
    const { data } = await ownerAal2
      .from("inbox_items")
      .delete()
      .not("id", "is", null)
      .select("id, result_type");
    expect(data!.map(({ id }) => id)).toContain(discarded.id);
    expect(data!.every(({ result_type }) => result_type === "discarded")).toBe(
      true,
    );
    expect((await ownerItem()).result_type).toBeNull();
    expect((await ownerItem(sorted.id)).result_type).toBe("task");
  });

  // A discarded item is the only one its owner could delete: the other sessions cannot either.
  it("a discarded item is not deleted by another user, aal1 or anon", async () => {
    await ownerAal2
      .from("inbox_items")
      .update({ processed_at: "now", result_type: "discarded" })
      .eq("id", itemId)
      .throwOnError();
    const before = await ownerItem();
    for (const client of [otherAal2, ownerAal1]) {
      const { data, error } = await client
        .from("inbox_items")
        .delete()
        .eq("id", itemId)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    const anon = await publishableClient()
      .from("inbox_items")
      .delete()
      .eq("id", itemId);
    expect(anon.error?.code).toBe("42501");
    expect(await ownerItem()).toEqual(before);
  });
});

// Who writes: RLS does not stop service_role, the trigger does.
const writers = [
  { writer: "the owner", client: () => ownerAal2 },
  { writer: "service_role", client: () => adminClient() },
];

describe.each(writers)("the trigger, for $writer", ({ client }) => {
  const update = (
    changes: TablesUpdate<"inbox_items">,
    id = itemId,
  ): PromiseLike<{ error: { code: string } | null; data: unknown }> =>
    client().from("inbox_items").update(changes).eq("id", id).select("id");

  async function expectUnchanged(changes: TablesUpdate<"inbox_items">) {
    const before = await ownerItem();
    expect((await update(changes)).error?.code).toBe(SORTED);
    expect(await ownerItem()).toEqual(before);
  }
  async function expectChanged(changes: TablesUpdate<"inbox_items">) {
    const { error, data } = await update(changes);
    expect(error).toBeNull();
    expect(data).toEqual([{ id: itemId }]);
  }
  // Every state written by hand, the ones that name an element with an invented id.
  const at = "2026-12-01T10:00:00+00:00";
  const targets: [string, TablesUpdate<"inbox_items">][] = [
    ["to be sorted", PENDING],
    ["discarded", { ...DISCARDED, result_id: null }],
    ...["task", "note", "event"].map(
      (result_type): [string, TablesUpdate<"inbox_items">] => [
        result_type,
        { processed_at: at, result_type, result_id: randomUUID() },
      ],
    ),
  ];
  const single: [string, TablesUpdate<"inbox_items">][] = [
    ["text", { text: "Rewritten" }],
    ["the same text", { text: "Owner item" }],
    ["source", { source: "pwa" }],
    ["id", { id: randomUUID() }],
    ["created_at", { created_at: at }],
    ["updated_at", { updated_at: at }],
    ["processed_at", { processed_at: at }],
    ["result_type", { result_type: "note" }],
    ["result_type, another", { result_type: "task" }],
    ["result_id", { result_id: randomUUID() }],
    ["processed_at alone to null", { processed_at: null }],
  ];

  describe.each(sortedStates)("$state", ({ state, reach }) => {
    beforeEach(() => reach(itemId));

    it.each(single)("does not change: %s", async (_, changes) => {
      await expectUnchanged(changes);
    });

    it("does not change owner", async () => {
      await expectUnchanged({ user_id: other.id });
    });

    it.each(targets)("does not become: %s", async (_, target) => {
      await expectUnchanged(target);
    });

    it("is not overwritten by an upsert", async () => {
      const before = await ownerItem();
      const { error } = await client()
        .from("inbox_items")
        .upsert({ id: itemId, text: "Again", user_id: owner.id });
      expect(error?.code).toBe(SORTED);
      expect(await ownerItem()).toEqual(before);
    });

    it("stops an update of many rows, that changes none", async () => {
      const another = await createItem({ text: "To be sorted" });
      const { error } = await client()
        .from("inbox_items")
        .update({ text: "All" })
        .in("id", [itemId, another.id]);
      expect(error?.code).toBe(SORTED);
      expect((await ownerItem(another.id)).text).toBe("To be sorted");
    });

    const returns = !state.includes("event");
    describe("once its element is gone", () => {
      beforeEach(async () => {
        const { result_type, result_id } = await ownerItem();
        if (result_type === "event") return;
        await ownerAal2
          .from(result_type === "task" ? "tasks" : "notes")
          .delete()
          .eq("id", result_id!)
          .throwOnError();
      });

      it(`goes back to be sorted: ${returns}`, async () => {
        if (!returns) return expectUnchanged(PENDING);
        const before = await ownerItem();
        await expectChanged(PENDING);
        const after = await ownerItem();
        expect(after).toEqual({
          ...before,
          ...PENDING,
          updated_at: after.updated_at,
        });
        expect(Date.parse(after.updated_at)).toBeGreaterThan(
          Date.parse(before.updated_at),
        );
      });

      it("updated_at is still the one of the database", async () => {
        if (!returns) return;
        await expectChanged({ ...PENDING, updated_at: "2000-01-01T00:00:00Z" });
        expect(Date.parse((await ownerItem()).updated_at)).toBeGreaterThan(
          Date.parse("2026-01-01T00:00:00Z"),
        );
      });

      it.each(single)("does not change: %s", async (_, changes) => {
        await expectUnchanged(changes);
      });

      it.each(targets.slice(1))("does not become: %s", async (_, target) => {
        await expectUnchanged(target);
      });

      it.each(
        single.filter(
          ([column]) => !/processed|result|updated_at|the same/.test(column),
        ),
      )("does not go back with another: %s", async (_, changes) => {
        await expectUnchanged({ ...PENDING, ...changes });
      });

      it("does not go back to another owner", async () => {
        await expectUnchanged({ ...PENDING, user_id: other.id });
      });
    });
  });

  describe.each(otherStates)("$state", ({ reach }) => {
    beforeEach(() => reach(itemId));

    it.each(targets)("becomes: %s", async (_, target) => {
      await expectChanged(target);
      expect(await ownerItem()).toMatchObject(
        target.processed_at === "now"
          ? { ...target, processed_at: expect.any(String) }
          : target,
      );
    });

    it("its text changes", async () => {
      await expectChanged({ text: "Rewritten" });
      expect((await ownerItem()).text).toBe("Rewritten");
    });
  });
});

describe("the trigger and what the caller cannot see", () => {
  // A made-up result_id that names a row of someone else (ADR-0011: accepted).
  const namingTaskOf = async (client: DbClient) => {
    const { data } = await client
      .from("tasks")
      .insert({ title: "Theirs" })
      .select()
      .single()
      .throwOnError();
    const item = await createItem({
      text: "Made up",
      processed_at: "now",
      result_type: "task",
      result_id: data.id,
    });
    const task = () =>
      client.from("tasks").select().eq("id", data.id).single().throwOnError();
    return { item, created: data, task };
  };

  it("another user's task counts as missing: the caller's own item is reopened, no more", async () => {
    const { item, created, task } = await namingTaskOf(otherAal2);
    const { error } = await ownerAal2
      .from("inbox_items")
      .update(PENDING)
      .eq("id", item.id);
    expect(error).toBeNull();
    expect(await ownerItem(item.id)).toMatchObject({
      ...PENDING,
      text: "Made up",
    });
    expect((await task()).data).toEqual(created);
  });

  it("service_role sees every row: the same item stays", async () => {
    const { item } = await namingTaskOf(otherAal2);
    const { error } = await adminClient()
      .from("inbox_items")
      .update(PENDING)
      .eq("id", item.id);
    expect(error?.code).toBe(SORTED);
    expect((await ownerItem(item.id)).result_type).toBe("task");
  });

  it("the owner's own task cannot be put out of sight", async () => {
    const { item, created, task } = await namingTaskOf(ownerAal2);
    const move = await ownerAal2
      .from("tasks")
      .update({ user_id: other.id })
      .eq("id", created.id);
    expect(move.error?.code).toBe("42501");
    for (const client of [ownerAal1, otherAal2]) {
      const { data, error } = await client
        .from("inbox_items")
        .update(PENDING)
        .eq("id", item.id)
        .select();
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
    expect((await ownerItem(item.id)).result_type).toBe("task");
    expect((await task()).data).toEqual(created);
  });

  it("the functions touch neither someone else's task nor someone else's item", async () => {
    const { item, created, task } = await namingTaskOf(otherAal2);
    for (const client of [ownerAal2, otherAal2]) {
      const { error } = await client.rpc("return_task_to_inbox", {
        p_task_id: created.id,
      });
      expect(error?.code).toBe(NOT_RETURNABLE);
    }
    expect((await task()).data).toEqual(created);
    expect(await ownerItem(item.id)).toEqual(item);
  });

  it("fires before set_updated_at, and for every update", () => {
    expect(
      localSql(
        `select tgname, tgenabled from pg_trigger
         where tgrelid = 'public.inbox_items'::regclass and not tgisinternal order by 1;`,
      ),
    ).toEqual(["inbox_items_protect_sorted|O", "inbox_items_set_updated_at|O"]);
  });
});

// Runs `body` in a trigger of a table while `run` goes on.
async function withTrigger<Result>(
  timing: string,
  table: string,
  body: string,
  run: () => Promise<Result>,
): Promise<Result> {
  const remove = `set client_min_messages = warning;
    drop trigger if exists zz_test on public.${table};
    drop function if exists public.zz_test();`;
  localSql(
    `${remove}
     create function public.zz_test() returns trigger language plpgsql as $$
     begin ${body} return coalesce(new, old); end $$;
     create trigger zz_test ${timing} on public.${table}
     for each row execute function public.zz_test();`,
  );
  try {
    return await run();
  } finally {
    localSql(remove);
  }
}
const SLOW = "perform pg_sleep(0.6);";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.each([
  {
    name: "return_task_to_inbox",
    type: "task",
    table: "tasks",
    sort: sortings[0].sort,
    giveBack: (client: DbClient, id: string) =>
      client.rpc("return_task_to_inbox", { p_task_id: id }),
    otherWay: (client: DbClient, id: string) =>
      client.rpc("return_note_to_inbox", { p_note_id: id }),
    setStatus: (id: string, status: "end" | "open" | "progress") =>
      ownerAal2
        .from("tasks")
        .update({
          status: (
            { end: "done", open: "todo", progress: "in_progress" } as const
          )[status],
        })
        .eq("id", id)
        .select("id"),
  },
  {
    name: "return_note_to_inbox",
    type: "note",
    table: "notes",
    sort: sortings[1].sort,
    giveBack: (client: DbClient, id: string) =>
      client.rpc("return_note_to_inbox", { p_note_id: id }),
    otherWay: (client: DbClient, id: string) =>
      client.rpc("return_task_to_inbox", { p_task_id: id }),
    setStatus: (id: string, status: "end" | "open" | "progress") =>
      ownerAal2
        .from("notes")
        .update({
          status: (
            { end: "abandoned", open: "active", progress: "active" } as const
          )[status],
        })
        .eq("id", id)
        .select("id"),
  },
] as const)("$name", ({ type, table, sort, giveBack, otherWay, setStatus }) => {
  let elementId: string;

  beforeEach(async () => {
    const { data, error } = await sort(ownerAal2, itemId, {
      area: ownerAreaId,
    });
    if (error) throw error;
    elementId = data;
  });

  // As the owner of the database: what is there, whoever asks.
  const element = (id = elementId) =>
    localSql(
      `select to_jsonb(e) from public.${table} as e where id = '${id}';`,
    );
  const everything = async (id = elementId) => ({
    item: await ownerItem(),
    element: element(id),
    created: created(),
  });

  async function expectRefused(
    call: () => PromiseLike<{ error: { code: string } | null }>,
    code: string = NOT_RETURNABLE,
  ) {
    const before = await everything();
    expect((await call()).error?.code).toBe(code);
    expect(await everything()).toEqual(before);
  }

  it("deletes the element and reopens the item, nothing else", async () => {
    const neighbour = await createItem({ text: "Neighbour" });
    const { data: neighbourId } = await sort(ownerAal2, neighbour.id);
    const neighbours = async () => [
      await ownerItem(neighbour.id),
      element(neighbourId!),
    ];
    const before = {
      item: await ownerItem(),
      count: created(),
      neighbours: await neighbours(),
    };
    expect((await giveBack(ownerAal2, elementId)).error).toBeNull();

    expect(element()).toEqual([]);
    expect(created()).toBe(before.count - 1);
    const after = await ownerItem();
    expect(after).toEqual({
      ...before.item,
      ...PENDING,
      updated_at: after.updated_at,
    });
    expect(await neighbours()).toEqual(before.neighbours);
  });

  it("takes back what was changed and is in progress", async () => {
    await setStatus(elementId, "progress").throwOnError();
    expect((await giveBack(ownerAal2, elementId)).error).toBeNull();
    expect((await ownerItem()).processed_at).toBeNull();
  });

  it("refuses what ended, until it is open again", async () => {
    await setStatus(elementId, "end").throwOnError();
    await expectRefused(() => giveBack(ownerAal2, elementId));
    await setStatus(elementId, "open").throwOnError();
    expect((await giveBack(ownerAal2, elementId)).error).toBeNull();
  });

  it("refuses what was not born from the Inbox", async () => {
    const { data } = await ownerAal2
      .from(table)
      .insert({ title: "Direct" })
      .select("id")
      .single()
      .throwOnError();
    const before = await everything(data.id);
    const { error } = await giveBack(ownerAal2, data.id);
    expect(error?.code).toBe(NOT_RETURNABLE);
    expect(await everything(data.id)).toEqual(before);
  });

  it("refuses an item of the other kind with that id", async () => {
    const { data } = await ownerAal2
      .from(table)
      .insert({ title: "Direct" })
      .select("id")
      .single()
      .throwOnError();
    const wrong = await createItem({
      text: "Made up",
      processed_at: "now",
      result_type: type === "task" ? "note" : "task",
      result_id: data.id,
    });
    expect((await giveBack(ownerAal2, data.id)).error?.code).toBe(
      NOT_RETURNABLE,
    );
    expect(element(data.id)).toHaveLength(1);
    expect(await ownerItem(wrong.id)).toEqual(wrong);
  });

  it("refuses what does not exist, or was deleted by hand", async () => {
    await expectRefused(() => giveBack(ownerAal2, randomUUID()));
    await ownerAal2.from(table).delete().eq("id", elementId).throwOnError();
    await expectRefused(() => giveBack(ownerAal2, elementId));
    expect((await ownerItem()).result_id).toBe(elementId);
  });

  it("refuses the second time", async () => {
    await giveBack(ownerAal2, elementId);
    await expectRefused(() => giveBack(ownerAal2, elementId));
  });

  it("refuses the id of the other kind", async () => {
    await expectRefused(() => otherWay(ownerAal2, elementId));
  });

  it("refuses another user, the owner with aal1 and anon", async () => {
    await expectRefused(() => giveBack(otherAal2, elementId));
    await expectRefused(() => giveBack(ownerAal1, elementId));
    await expectRefused(
      () => giveBack(publishableClient(), elementId),
      "42501",
    );
  });

  it("is not for service_role", async () => {
    await expectRefused(() => giveBack(adminClient(), elementId), "42501");
  });

  it("two items that name the same element go back together", async () => {
    const twin = await createItem({
      text: "Twin",
      processed_at: "now",
      result_type: type,
      result_id: elementId,
    });
    expect((await giveBack(ownerAal2, elementId)).error).toBeNull();
    for (const id of [itemId, twin.id])
      expect(await ownerItem(id)).toMatchObject(PENDING);
  });

  it("the item can be sorted again, to another element", async () => {
    await giveBack(ownerAal2, elementId);
    const { data, error } = await sort(ownerAal2, itemId);
    expect(error).toBeNull();
    expect(data).not.toBe(elementId);
    expect(await ownerItem()).toMatchObject({
      text: "Owner item",
      result_type: type,
      result_id: data,
    });
  });

  it("changes nothing if the item cannot be reopened", async () => {
    await withTrigger(
      "before update",
      "inbox_items",
      // Proof that the deletion has happened: this runs as the caller, in its transaction.
      `if exists (select 1 from public.${table} where id = old.result_id) then
           raise exception 'too early';
         end if;
         raise exception 'no' using errcode = 'PT418';`,
      () => expectRefused(() => giveBack(ownerAal2, elementId), "PT418"),
    );
    expect((await giveBack(ownerAal2, elementId)).error).toBeNull();
  });

  it("changes nothing if the deletion fails", async () => {
    await withTrigger(
      "before delete",
      table,
      "raise exception 'no' using errcode = 'PT418';",
      () => expectRefused(() => giveBack(ownerAal2, elementId), "PT418"),
    );
  });

  // As a narrower delete policy would do: no error, zero rows. The trigger is the safety net.
  it("changes nothing if the deletion removes no row", async () => {
    await withTrigger("before delete", table, "return null;", () =>
      expectRefused(() => giveBack(ownerAal2, elementId), SORTED),
    );
  });

  describe("together with", () => {
    const isBack = async () => {
      expect(element()).toEqual([]);
      expect(await ownerItem()).toMatchObject(PENDING);
    };

    it("itself: one succeeds", async () => {
      const results = await withTrigger("before delete", table, SLOW, () =>
        Promise.all(
          Array.from({ length: 6 }, () => giveBack(ownerAal2, elementId)),
        ),
      );
      expect(results.map(({ error }) => error?.code ?? "ok").sort()).toEqual([
        ...Array(5).fill(NOT_RETURNABLE),
        "ok",
      ]);
      await isBack();
    });

    // The trigger makes the first hold its lock: the second arrives meanwhile, and has to wait.
    it("the end of the element, which came first: refused", async () => {
      const [ended, returned] = await withTrigger(
        "before update",
        table,
        SLOW,
        async () => {
          const first = setStatus(elementId, "end").then((result) => result);
          await pause(200);
          return Promise.all([first, giveBack(ownerAal2, elementId)]);
        },
      );
      expect(ended.data).toEqual([{ id: elementId }]);
      expect(returned.error?.code).toBe(NOT_RETURNABLE);
      expect(element()).toHaveLength(1);
      expect((await ownerItem()).result_id).toBe(elementId);
    });

    it("the end of the element, which came second: it finds nothing", async () => {
      const [returned, ended] = await withTrigger(
        "before delete",
        table,
        SLOW,
        async () => {
          const first = giveBack(ownerAal2, elementId).then((r) => r);
          await pause(200);
          return Promise.all([first, setStatus(elementId, "end")]);
        },
      );
      expect(returned.error).toBeNull();
      expect(ended.error).toBeNull();
      expect(ended.data).toEqual([]);
      await isBack();
    });

    it("a deletion by hand, which came first: refused, the item stays sorted", async () => {
      const [deleted, returned] = await withTrigger(
        "before delete",
        table,
        SLOW,
        async () => {
          const first = ownerAal2
            .from(table)
            .delete()
            .eq("id", elementId)
            .then((result) => result);
          await pause(200);
          return Promise.all([first, giveBack(ownerAal2, elementId)]);
        },
      );
      expect(deleted.error).toBeNull();
      expect(returned.error?.code).toBe(NOT_RETURNABLE);
      expect((await ownerItem()).result_id).toBe(elementId);
    });

    it("a new sorting of the same item, before it is over: refused", async () => {
      const [returned, sortedAgain] = await withTrigger(
        "before delete",
        table,
        SLOW,
        async () => {
          const first = giveBack(ownerAal2, elementId).then((r) => r);
          await pause(200);
          // Not to be sorted yet, as far as this one can see.
          return Promise.all([first, sort(ownerAal2, itemId)]);
        },
      );
      expect(returned.error).toBeNull();
      expect(sortedAgain.error?.code).toBe(NOT_PENDING);
      await isBack();
    });

    it("a reopening by hand while the deletion is not over: refused", async () => {
      const [deleted, reopened] = await withTrigger(
        "before delete",
        table,
        SLOW,
        async () => {
          const first = ownerAal2
            .from(table)
            .delete()
            .eq("id", elementId)
            .then((result) => result);
          await pause(200);
          return Promise.all([
            first,
            ownerAal2.from("inbox_items").update(PENDING).eq("id", itemId),
          ]);
        },
      );
      expect(deleted.error).toBeNull();
      expect(reopened.error?.code).toBe(SORTED);
    });

    it("everything at once: no deadlock, and the two sides always agree", async () => {
      for (let round = 0; round < 8; round++) {
        const { id } = await createItem({ text: "Contended" });
        const { data: current } = await sort(ownerAal2, id);
        const results = await Promise.all([
          giveBack(ownerAal2, current!),
          setStatus(current!, "end"),
          sort(ownerAal2, id),
          ownerAal2.from("inbox_items").update(PENDING).eq("id", id),
          giveBack(ownerAal2, current!),
          sort(ownerAal2, id),
          setStatus(current!, "progress"),
        ]);
        // 40P01 would be a deadlock.
        for (const { error } of results)
          expect([undefined, "PT409"]).toContain(error?.code);
        const item = await ownerItem(id);
        if (item.result_id === null) expect(element(current!)).toEqual([]);
        else expect(element(item.result_id)).toHaveLength(1);
      }
    });
  });
});

// Task 1.12 (ADR-0015): a skipped task is closed, like a done one. Only open tasks go back.
describe("return_task_to_inbox and a skipped task", () => {
  it("refuses it, changing nothing, until it is resumed", async () => {
    const { data: taskId, error } = await sortings[0].sort(ownerAal2, itemId);
    if (error) throw error;
    await ownerAal2
      .from("tasks")
      .update({ status: "skipped", skip_reason: "Not now" })
      .eq("id", taskId)
      .throwOnError();
    const task = () =>
      localSql(
        `select status, skip_reason from public.tasks where id = '${taskId}';`,
      );
    const item = await ownerItem();

    const { error: refused } = await ownerAal2.rpc("return_task_to_inbox", {
      p_task_id: taskId,
    });
    expect(refused?.code).toBe(NOT_RETURNABLE);
    expect(task()).toEqual(["skipped|Not now"]);
    expect(await ownerItem()).toEqual(item);

    await ownerAal2
      .from("tasks")
      .update({ status: "todo" })
      .eq("id", taskId)
      .throwOnError();
    const { error: back } = await ownerAal2.rpc("return_task_to_inbox", {
      p_task_id: taskId,
    });
    expect(back).toBeNull();
    expect(task()).toEqual([]);
    expect(await ownerItem()).toMatchObject(PENDING);
  });
});

// Task 1.13 (ADR-0016): an abandoned note is closed. Only active notes go back. The function is the
// one redefined by note_abandoned: the old one compared with 'archived', which no longer exists.
describe("return_note_to_inbox and an abandoned note", () => {
  it("refuses it, changing nothing, until it is active again", async () => {
    const { data: noteId, error } = await sortings[1].sort(ownerAal2, itemId);
    if (error) throw error;
    await ownerAal2
      .from("notes")
      .update({ status: "abandoned", abandon_reason: "Not now" })
      .eq("id", noteId)
      .throwOnError();
    const note = () =>
      localSql(
        `select status, abandon_reason from public.notes where id = '${noteId}';`,
      );
    const item = await ownerItem();

    const { error: refused } = await ownerAal2.rpc("return_note_to_inbox", {
      p_note_id: noteId,
    });
    expect(refused?.code).toBe(NOT_RETURNABLE);
    expect(note()).toEqual(["abandoned|Not now"]);
    expect(await ownerItem()).toEqual(item);

    await ownerAal2
      .from("notes")
      .update({ status: "active" })
      .eq("id", noteId)
      .throwOnError();
    const { error: back } = await ownerAal2.rpc("return_note_to_inbox", {
      p_note_id: noteId,
    });
    expect(back).toBeNull();
    expect(note()).toEqual([]);
    expect(await ownerItem()).toMatchObject(PENDING);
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
         where table_schema = 'public' and table_name = 'inbox_items'
           and grantee = '${role}' order by 1;`,
      ),
    ).toEqual(privileges);
  });
});

describe("deleting the user", () => {
  // The delete policy is about the items one deletes; this comes from auth.users.
  it("deletes the items, whatever their state", async () => {
    const email = "rls-inbox-deleted@example.invalid";
    const user = await createTestUser(email);
    const { client } = await enrollTotp(user);
    const { data } = await client
      .from("inbox_items")
      .insert([
        { text: "To be sorted" },
        { text: "Sorted" },
        { text: "Discarded" },
      ])
      .select("id");
    expect((await sortings[0].sort(client, data![1].id)).error).toBeNull();
    await client
      .from("inbox_items")
      .update({ processed_at: "now", result_type: "discarded" })
      .eq("id", data![2].id)
      .throwOnError();
    const count = () =>
      localSql(
        `select count(*) from public.inbox_items where user_id = '${user.id}';`,
      );
    expect(count()).toEqual(["3"]);

    await deleteUsersByEmail(email);
    expect(count()).toEqual(["0"]);
  });
});

describe("another user with aal2", () => {
  it("does not see the owner's items", async () => {
    const { data, error } = await otherAal2.from("inbox_items").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("does not change or delete them", async () => {
    const before = await ownerItem();

    const update = await otherAal2
      .from("inbox_items")
      .update({ text: "Stolen" })
      .eq("id", itemId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await otherAal2
      .from("inbox_items")
      .delete()
      .eq("id", itemId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerItem()).toEqual(before);
  });

  it("does not take over an item by using its id", async () => {
    const before = await ownerItem();
    const { error } = await otherAal2
      .from("inbox_items")
      .insert({ id: itemId, text: "Stolen" });
    expect(error?.code).toBe("23505");
    const upsert = await otherAal2
      .from("inbox_items")
      .upsert({ id: itemId, text: "Stolen" });
    expect(upsert.error?.code).toBe("42501");
    expect(await ownerItem()).toEqual(before);
  });
});

describe("owner with aal1 (password only)", () => {
  it("reads nothing", async () => {
    const { data, error } = await ownerAal1.from("inbox_items").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("writes nothing", async () => {
    const before = await ownerItem();

    const { error: insertError } = await ownerAal1
      .from("inbox_items")
      .insert({ text: "From aal1" });
    expect(insertError?.code).toBe("42501");

    const update = await ownerAal1
      .from("inbox_items")
      .update({ text: "From aal1" })
      .eq("id", itemId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await ownerAal1
      .from("inbox_items")
      .delete()
      .eq("id", itemId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerItem()).toEqual(before);
  });
});

describe("anon", () => {
  it("has no access at all", async () => {
    const anon = publishableClient();
    const results = [
      await anon.from("inbox_items").select(),
      await anon.from("inbox_items").insert({ text: "A", user_id: owner.id }),
      await anon.from("inbox_items").update({ text: "A" }).eq("id", itemId),
      await anon.from("inbox_items").delete().eq("id", itemId),
    ];
    expect(results.map(({ error }) => error?.code)).toEqual(
      Array(4).fill("42501"),
    );
  });
});
