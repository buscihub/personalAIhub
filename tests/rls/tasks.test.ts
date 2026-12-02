import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Constants, type TablesInsert } from "@/lib/db/database.types";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  publishableClient,
  signedInClient,
  type DbClient,
  type TestUser,
} from "@/tests/helpers/users";

// Task 1.1 (design doc §3.4): who can see and write `tasks`, and what the database guarantees.

const OWNER_EMAIL = "rls-tasks-owner@example.invalid";
const OTHER_EMAIL = "rls-tasks-other@example.invalid";

let owner: TestUser;
let other: TestUser;
let ownerAal2: DbClient;
let ownerAal1: DbClient;
let otherAal2: DbClient;
let ownerAreaId: string;
let otherAreaId: string;
let taskId: string;

async function createArea(client: DbClient): Promise<string> {
  const { data, error } = await client
    .from("areas")
    .insert({ name: "Area" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function createTask(task: TablesInsert<"tasks">) {
  const { data, error } = await ownerAal2
    .from("tasks")
    .insert(task)
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function updateTask(id: string, changes: Partial<TablesInsert<"tasks">>) {
  const { data, error } = await ownerAal2
    .from("tasks")
    .update(changes)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

// The row as the owner sees it: proves that a refused operation changed nothing.
async function ownerTask() {
  const { data, error } = await ownerAal2
    .from("tasks")
    .select()
    .eq("id", taskId)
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

// A fresh task for every test.
beforeEach(async () => {
  taskId = (await createTask({ title: "Owner task" })).id;
});

describe("owner with aal2", () => {
  it("creates a task from its title alone", async () => {
    expect(await ownerTask()).toMatchObject({
      user_id: owner.id,
      title: "Owner task",
      notes: null,
      status: "todo",
      priority: null,
      due_date: null,
      area_id: null,
      completed_at: null,
    });
  });

  it("creates, updates and deletes a full task in its own area", async () => {
    const task = await createTask({
      title: "Full",
      notes: "Notes",
      status: "in_progress",
      priority: "high",
      due_date: "2026-12-31",
      area_id: ownerAreaId,
    });

    const updated = await updateTask(task.id, {
      title: "Renamed",
      area_id: null,
    });
    expect(updated).toMatchObject({ title: "Renamed", area_id: null });
    expect(updated.created_at).toBe(task.created_at);
    expect(Date.parse(updated.updated_at)).toBeGreaterThan(
      Date.parse(task.updated_at),
    );

    const { data, error } = await ownerAal2
      .from("tasks")
      .delete()
      .eq("id", task.id)
      .select("id");
    expect(error).toBeNull();
    expect(data).toEqual([{ id: task.id }]);
  });

  it("cannot give a task to another user, nor create one for them", async () => {
    const { error } = await ownerAal2
      .from("tasks")
      .update({ user_id: other.id })
      .eq("id", taskId);
    expect(error?.code).toBe("42501");
    expect((await ownerTask()).user_id).toBe(owner.id);

    const { error: insertError } = await ownerAal2
      .from("tasks")
      .insert({ title: "Planted", user_id: other.id });
    expect(insertError?.code).toBe("42501");
  });

  it("cannot use another user's area", async () => {
    const { error } = await ownerAal2
      .from("tasks")
      .insert({ title: "Wrong area", area_id: otherAreaId });
    expect(error?.code).toBe("23503");

    const { error: updateError } = await ownerAal2
      .from("tasks")
      .update({ area_id: otherAreaId })
      .eq("id", taskId);
    expect(updateError?.code).toBe("23503");
  });

  it.each(["", "   ", "\t\n"])("refuses the blank title %j", async (title) => {
    const { error } = await ownerAal2.from("tasks").insert({ title });
    expect(error?.code).toBe("23514");

    const { error: updateError } = await ownerAal2
      .from("tasks")
      .update({ title })
      .eq("id", taskId);
    expect(updateError?.code).toBe("23514");
  });
});

describe("completed_at", () => {
  it("is set when the task becomes done and cleared when it is reopened", async () => {
    const done = await updateTask(taskId, { status: "done" });
    expect(done.completed_at).not.toBeNull();

    const reopened = await updateTask(taskId, { status: "in_progress" });
    expect(reopened.completed_at).toBeNull();
  });

  it("does not move when a done task is edited or saved as done again", async () => {
    const done = await updateTask(taskId, { status: "done" });

    const edited = await updateTask(taskId, {
      title: "Edited",
      status: "done",
      completed_at: "2000-01-01T00:00:00Z",
    });
    expect(edited.completed_at).toBe(done.completed_at);
  });

  it("cannot be set on a task that is not done", async () => {
    const task = await updateTask(taskId, {
      completed_at: "2000-01-01T00:00:00Z",
    });
    expect(task.completed_at).toBeNull();

    const created = await createTask({
      title: "Not done",
      completed_at: "2000-01-01T00:00:00Z",
    });
    expect(created.completed_at).toBeNull();
  });

  it("is set on a task created as done, keeping a given date", async () => {
    const created = await createTask({ title: "Done", status: "done" });
    expect(created.completed_at).not.toBeNull();

    const imported = await createTask({
      title: "Imported",
      status: "done",
      completed_at: "2025-06-01T10:00:00Z",
    });
    expect(Date.parse(imported.completed_at!)).toBe(
      Date.parse("2025-06-01T10:00:00Z"),
    );
  });
});

describe("enums", () => {
  it("sort in the declared order, empty priority last", async () => {
    const { data: created, error } = await ownerAal2
      .from("tasks")
      .insert([
        { title: "a", priority: "low", status: "done" },
        { title: "b", priority: null, status: "in_progress" },
        { title: "c", priority: "high", status: "todo" },
        { title: "d", priority: "medium", status: "done" },
      ])
      .select("id");
    expect(error).toBeNull();
    // Only these four: the other tests leave their own tasks behind.
    const ids = created!.map(({ id }) => id);
    expect(ids).toHaveLength(4);

    const byPriority = await ownerAal2
      .from("tasks")
      .select("priority")
      .in("id", ids)
      .order("priority", { nullsFirst: false });
    expect(byPriority.error).toBeNull();
    expect(byPriority.data?.map(({ priority }) => priority)).toEqual([
      "high",
      "medium",
      "low",
      null,
    ]);

    const byStatus = await ownerAal2
      .from("tasks")
      .select("status")
      .in("id", ids)
      .order("status");
    expect(byStatus.error).toBeNull();
    expect(byStatus.data?.map(({ status }) => status)).toEqual([
      "todo",
      "in_progress",
      "done",
      "done",
    ]);
  });

  it("are in the generated types in the same order", () => {
    expect(Constants.public.Enums).toEqual({
      note_kind: ["idea", "resource", "note"],
      note_status: ["active", "archived"],
      task_priority: ["high", "medium", "low"],
      task_status: ["todo", "in_progress", "done"],
    });
  });
});

describe("another user with aal2", () => {
  it("does not see the owner's tasks", async () => {
    const { data, error } = await otherAal2.from("tasks").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("does not change or delete them", async () => {
    const before = await ownerTask();

    const update = await otherAal2
      .from("tasks")
      .update({ title: "Stolen" })
      .eq("id", taskId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await otherAal2
      .from("tasks")
      .delete()
      .eq("id", taskId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerTask()).toEqual(before);
  });
});

describe("owner with aal1 (password only)", () => {
  it("reads nothing", async () => {
    const { data, error } = await ownerAal1.from("tasks").select();
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("writes nothing", async () => {
    const before = await ownerTask();

    const { error: insertError } = await ownerAal1
      .from("tasks")
      .insert({ title: "From aal1" });
    expect(insertError?.code).toBe("42501");

    const update = await ownerAal1
      .from("tasks")
      .update({ title: "From aal1" })
      .eq("id", taskId)
      .select();
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const deletion = await ownerAal1
      .from("tasks")
      .delete()
      .eq("id", taskId)
      .select();
    expect(deletion.error).toBeNull();
    expect(deletion.data).toEqual([]);

    expect(await ownerTask()).toEqual(before);
  });
});

describe("anon", () => {
  it("has no access at all", async () => {
    const anon = publishableClient();
    const results = [
      await anon.from("tasks").select(),
      await anon.from("tasks").insert({ title: "Anon", user_id: owner.id }),
      await anon.from("tasks").update({ title: "Anon" }).eq("id", taskId),
      await anon.from("tasks").delete().eq("id", taskId),
    ];
    expect(results.map(({ error }) => error?.code)).toEqual(
      Array(4).fill("42501"),
    );
  });
});
