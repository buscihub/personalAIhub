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
import { today } from "@/lib/core/time";
import type { NewTask } from "@/lib/modules/organizzazione/tasks/schema";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollTotp,
  signedInClient,
  type DbClient,
} from "@/tests/helpers/users";

// Task 1.2: the repositories of tasks and areas against the local database. The client of the
// request (cookies) is replaced by one signed in here: RLS and triggers are the real ones.

let session: DbClient;
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => session,
}));

const {
  countTasksInArea,
  createTask,
  deleteTask,
  getTask,
  listTasks,
  resumeTask,
  setTaskDone,
  skipTask,
  updateTask,
} = await import("@/lib/modules/organizzazione/tasks/repository");
const { listAreas, selectableAreas } = await import("@/lib/core/areas");

const OWNER = "repo-tasks-owner@example.invalid";
const OTHER = "repo-tasks-other@example.invalid";
const NO_ONE = "00000000-0000-4000-8000-000000000000";

let owner: DbClient;
let ownerAal1: DbClient;
let other: DbClient;
let studio: string;
let archived: string;
let otherArea: string;

async function createArea(
  client: DbClient,
  area: { name: string; sort_order?: number; archived?: boolean },
) {
  const { data, error } = await client
    .from("areas")
    .insert(area)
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
  archived = await createArea(owner, {
    name: "Vecchia",
    sort_order: 2,
    archived: true,
  });
  studio = await createArea(owner, { name: "Studio", sort_order: 1 });
  otherArea = await createArea(other, { name: "Altrui" });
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
    const { error } = await client.from("tasks").delete().neq("id", NO_ONE);
    if (error) throw error;
  }
});

const newTask = (fields: Partial<NewTask> = {}): NewTask => ({
  title: "Ripassare",
  notes: null,
  priority: null,
  due_date: null,
  area_id: null,
  ...fields,
});

async function create(fields: Partial<NewTask> = {}) {
  const result = await createTask(newTask(fields));
  if (!result.ok) throw new Error(result.reason);
  return result.task;
}

// Around the repository: a task that had its area before the area was archived.
async function seed(fields: Partial<NewTask>) {
  const { data, error } = await owner
    .from("tasks")
    .insert(newTask(fields))
    .select("id")
    .single();
  if (error) throw error;
  return (await getTask(data.id))!;
}

const titles = async (...filters: Parameters<typeof listTasks>) =>
  (await listTasks(...filters)).map(({ title }) => title);

async function completedAt(id: string) {
  const { data, error } = await owner
    .from("tasks")
    .select("completed_at")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data.completed_at;
}

describe("create and read", () => {
  it("creates a task with only the title", async () => {
    const task = await create();
    expect(task).toMatchObject({ ...newTask(), status: "todo" });
    expect(await getTask(task.id)).toEqual(task);
  });

  it("creates a task in progress, when the form says so", async () => {
    const result = await createTask({ ...newTask(), status: "in_progress" });
    expect(result.ok && result.task.status).toBe("in_progress");
  });

  it("creates a task with every field", async () => {
    const fields = newTask({
      notes: "Capitolo 3\nEsercizi",
      priority: "high",
      due_date: "2028-02-29",
      area_id: studio,
    });
    expect(await create(fields)).toMatchObject(fields);
  });

  it("gives null for an id that does not exist", async () => {
    expect(await getTask(NO_ONE)).toBeNull();
  });

  it.each([["of someone else"], ["that does not exist"]])(
    "refuses an area %s",
    async (which) => {
      const area_id = which === "of someone else" ? otherArea : NO_ONE;
      expect(await createTask(newTask({ area_id }))).toEqual({
        ok: false,
        reason: "unknown_area",
      });
      expect(await listTasks()).toEqual([]);
    },
  );

  it("throws on what the schema should have stopped, without quoting the row", async () => {
    const failure = createTask(newTask({ title: "  ", notes: "secret" }));
    await expect(failure).rejects.toThrow(
      /^\[db\] tasks\.create failed \(23514\)$/,
    );
  });
});

describe("update", () => {
  it("changes every field", async () => {
    const { id } = await create({ due_date: "2026-12-01", area_id: studio });
    const changes = {
      ...newTask({ title: "Esame", priority: "low", notes: "Aula 2" }),
      status: "in_progress" as const,
    };
    expect(await updateTask(id, changes)).toMatchObject({
      ok: true,
      task: { id, ...changes },
    });
    expect(await getTask(id)).toMatchObject(changes);
  });

  it("gives a new updated_at at each change (the key of the form)", async () => {
    const task = await create();
    const result = await updateTask(task.id, { ...newTask(), status: "todo" });
    if (!result.ok) throw new Error(result.reason);
    expect(result.task.updated_at).not.toBe(task.updated_at);
  });

  it("refuses an unknown area and changes nothing", async () => {
    const task = await create({ area_id: studio });
    expect(
      await updateTask(task.id, {
        ...newTask({ title: "Altro", area_id: otherArea }),
        status: "done",
      }),
    ).toEqual({ ok: false, reason: "unknown_area" });
    expect(await getTask(task.id)).toEqual(task);
  });

  it("says that a task is gone", async () => {
    expect(await updateTask(NO_ONE, { ...newTask(), status: "todo" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("setTaskDone", () => {
  it("completes and reopens", async () => {
    const { id } = await create();
    expect(await setTaskDone(id, true)).toEqual({ ok: true });
    expect((await getTask(id))?.status).toBe("done");
    expect(await completedAt(id)).not.toBeNull();
    expect(await setTaskDone(id, false)).toEqual({ ok: true });
    expect((await getTask(id))?.status).toBe("todo");
    expect(await completedAt(id)).toBeNull();
  });

  it("does not move the completion date of a task already done", async () => {
    const { id } = await create();
    await setTaskDone(id, true);
    const before = await completedAt(id);
    await setTaskDone(id, true);
    expect(await completedAt(id)).toBe(before);
  });

  it("does not take a task back from 'in progress'", async () => {
    const { id } = await create();
    await updateTask(id, { ...newTask(), status: "in_progress" });
    await setTaskDone(id, false);
    expect((await getTask(id))?.status).toBe("in_progress");
  });

  it("completes a task in progress", async () => {
    const { id } = await create();
    await updateTask(id, { ...newTask(), status: "in_progress" });
    expect(await setTaskDone(id, true)).toEqual({ ok: true });
    expect((await getTask(id))?.status).toBe("done");
  });

  it("does nothing for a task that is gone, and says so", async () => {
    expect(await setTaskDone(NO_ONE, true)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

// Task 1.12 (ADR-0015): skipped is closed, with an optional reason.
describe("skipTask and resumeTask", () => {
  it("skip an open task with a reason, and resume it as to do, without the reason", async () => {
    const { id } = await create();
    expect(await skipTask(id, "Non serve più")).toEqual({ ok: true });
    expect(await getTask(id)).toMatchObject({
      status: "skipped",
      skip_reason: "Non serve più",
    });
    expect(await completedAt(id)).toBeNull();

    expect(await resumeTask(id)).toEqual({ ok: true });
    expect(await getTask(id)).toMatchObject({
      status: "todo",
      skip_reason: null,
    });
  });

  it("skip a task in progress without a reason", async () => {
    const { id } = await create();
    await updateTask(id, { ...newTask(), status: "in_progress" });
    expect(await skipTask(id, null)).toEqual({ ok: true });
    expect(await getTask(id)).toMatchObject({
      status: "skipped",
      skip_reason: null,
    });
  });

  it("do not skip a task that is done or already skipped, and leave it as it is", async () => {
    const done = await create();
    await setTaskDone(done.id, true);
    const before = await getTask(done.id);
    expect(await skipTask(done.id, "Tardi")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(await getTask(done.id)).toEqual(before);

    const skipped = await create();
    await skipTask(skipped.id, "Primo motivo");
    expect(await skipTask(skipped.id, "Secondo")).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect((await getTask(skipped.id))?.skip_reason).toBe("Primo motivo");
  });

  it("resume only a skipped task: not one to do, in progress or done", async () => {
    const working = await create();
    await updateTask(working.id, { ...newTask(), status: "in_progress" });
    const done = await create();
    await setTaskDone(done.id, true);
    const todo = await create();
    for (const [id, status] of [
      [working.id, "in_progress"],
      [done.id, "done"],
      [todo.id, "todo"],
    ] as const) {
      expect(await resumeTask(id)).toEqual({
        ok: false,
        reason: "not_allowed",
      });
      expect((await getTask(id))?.status).toBe(status);
    }
  });

  it("say that a task is gone", async () => {
    expect(await skipTask(NO_ONE, null)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await resumeTask(NO_ONE)).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("do not complete a skipped task from its check: row and reason stay as they are", async () => {
    const { id } = await create();
    await skipTask(id, "Rimandato");
    const before = await getTask(id);
    expect(await setTaskDone(id, true)).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(await getTask(id)).toEqual(before);
    expect(before?.skip_reason).toBe("Rimandato");
    expect(await completedAt(id)).toBeNull();
    // Nor is it reopened: "Riapri" is only for a task that is done.
    expect(await setTaskDone(id, false)).toEqual({
      ok: false,
      reason: "not_allowed",
    });
    expect(await getTask(id)).toEqual(before);
  });

  it("do not let the form complete a skipped task: row and reason stay as they are", async () => {
    const { id } = await create();
    await skipTask(id, "Rimandato");
    const before = await getTask(id);
    expect(
      await updateTask(id, {
        ...newTask({ title: "Vecchia" }),
        status: "done",
      }),
    ).toEqual({ ok: false, reason: "not_allowed" });
    expect(await getTask(id)).toEqual(before);
    expect(await completedAt(id)).toBeNull();
  });

  it("let the form save a completed task as it is, and complete an open one", async () => {
    const done = await create();
    await setTaskDone(done.id, true);
    const completed = await completedAt(done.id);
    expect(
      await updateTask(done.id, {
        ...newTask({ title: "Nuovo" }),
        status: "done",
      }),
    ).toMatchObject({ ok: true, task: { title: "Nuovo", status: "done" } });
    expect(await completedAt(done.id)).toBe(completed);

    const todo = await create();
    expect(
      await updateTask(todo.id, { ...newTask(), status: "done" }),
    ).toMatchObject({ ok: true, task: { status: "done" } });
  });

  it("let the form take a skipped task back to do or in progress, without the reason", async () => {
    for (const status of ["todo", "in_progress"] as const) {
      const { id } = await create();
      await skipTask(id, "Rimandato");
      expect(await updateTask(id, { ...newTask(), status })).toMatchObject({
        ok: true,
        task: { status, skip_reason: null },
      });
    }
  });

  it("keep the reason when the form saves a skipped task as it is", async () => {
    const { id } = await create();
    await skipTask(id, "Rimandato");
    expect(
      await updateTask(id, {
        ...newTask({ title: "Nuovo" }),
        status: "skipped",
      }),
    ).toMatchObject({ ok: true, task: { status: "skipped" } });
    expect(await getTask(id)).toMatchObject({
      title: "Nuovo",
      status: "skipped",
      skip_reason: "Rimandato",
    });
    // Another status from the form: the trigger clears the reason.
    await updateTask(id, { ...newTask(), status: "in_progress" });
    expect((await getTask(id))?.skip_reason).toBeNull();
  });

  it("do not let the form put a task to do, in progress or done into 'skipped'", async () => {
    const todo = await create();
    const working = await create();
    await updateTask(working.id, { ...newTask(), status: "in_progress" });
    const done = await create();
    await setTaskDone(done.id, true);
    // A task resumed meanwhile, saved from a page that still showed it skipped.
    const resumed = await create();
    await skipTask(resumed.id, "Rimandato");
    await resumeTask(resumed.id);
    for (const { id } of [todo, working, done, resumed]) {
      const before = await getTask(id);
      expect(
        await updateTask(id, {
          ...newTask({ title: "Vecchia" }),
          status: "skipped",
        }),
      ).toEqual({ ok: false, reason: "not_allowed" });
      expect(await getTask(id)).toEqual(before);
    }
  });

  it("say that a task is gone before saying it is not skipped", async () => {
    expect(
      await updateTask(NO_ONE, { ...newTask(), status: "skipped" }),
    ).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("delete", () => {
  it("deletes one task, once", async () => {
    const { id } = await create();
    await create({ title: "Resta" });
    expect(await deleteTask(id)).toBe(true);
    expect(await deleteTask(id)).toBe(false);
    expect(await titles()).toEqual(["Resta"]);
  });
});

// Task 1.10: what the areas say when one of them cannot be deleted.
describe("countTasksInArea", () => {
  it("counts the tasks of an area, done ones included, only the user's", async () => {
    await create({ area_id: studio });
    const done = await create({ area_id: studio });
    await setTaskDone(done.id, true);
    await create({ area_id: null });
    expect(await countTasksInArea(studio)).toBe(2);
    expect(await countTasksInArea(archived)).toBe(0);

    session = other;
    expect(await countTasksInArea(studio)).toBe(0);
    session = ownerAal1;
    expect(await countTasksInArea(studio)).toBe(0);
  });
});

describe("list", () => {
  it("sorts by due date (none last), then priority (none last), then creation", async () => {
    await create({ title: "8 niente" });
    await create({ title: "9 niente, dopo" });
    await create({ title: "7 bassa", priority: "low" });
    await create({ title: "6 alta", priority: "high" });
    await create({ title: "5 dopo, alta", due_date: "2027-01-02" });
    await create({ title: "4 senza priorità", due_date: "2026-12-31" });
    await create({
      title: "3 bassa",
      due_date: "2026-12-31",
      priority: "low",
    });
    await create({
      title: "2 media",
      due_date: "2026-12-31",
      priority: "medium",
    });
    await create({
      title: "1 alta",
      due_date: "2026-12-31",
      priority: "high",
    });
    expect((await titles()).map((title) => title[0]).join("")).toBe(
      "123456789",
    );
  });

  it("hides the completed tasks unless asked for", async () => {
    await create({ title: "da fare", due_date: "2026-12-01" });
    const working = await create({ title: "in corso", due_date: "2026-12-02" });
    await updateTask(working.id, {
      ...newTask({ title: "in corso", due_date: "2026-12-02" }),
      status: "in_progress",
    });
    const done = await create({ title: "fatto", due_date: "2026-12-03" });
    await setTaskDone(done.id, true);

    expect(await titles()).toEqual(["da fare", "in corso"]);
    expect(await titles({ status: "todo" })).toEqual(["da fare"]);
    expect(await titles({ status: "in_progress" })).toEqual(["in corso"]);
    expect(await titles({ status: "done" })).toEqual(["fatto"]);
    expect(await titles({ status: "all" })).toEqual([
      "da fare",
      "in corso",
      "fatto",
    ]);
  });

  // Task 1.12: skipped is closed too, and has a filter of its own.
  it("hides the skipped tasks unless asked for", async () => {
    await create({ title: "da fare", due_date: "2026-12-01" });
    const skipped = await create({ title: "saltato", due_date: "2026-12-02" });
    await skipTask(skipped.id, null);

    expect(await titles()).toEqual(["da fare"]);
    expect(await titles({ status: "skipped" })).toEqual(["saltato"]);
    expect(await titles({ status: "all" })).toEqual(["da fare", "saltato"]);
    // The Today view asks for the default list up to today.
    expect(await titles({ dueBy: "2026-12-31" })).toEqual(["da fare"]);
  });

  it("up to a day: the late ones and the ones of that day, still to be done", async () => {
    await create({ title: "ieri", due_date: "2026-11-30" });
    await create({ title: "oggi", due_date: "2026-12-01" });
    await create({
      title: "oggi, alta",
      due_date: "2026-12-01",
      priority: "high",
    });
    await create({ title: "l'anno scorso", due_date: "2025-12-02" });
    await create({ title: "domani", due_date: "2026-12-02" });
    await create({ title: "senza scadenza", priority: "high" });
    for (const due_date of ["2026-11-30", "2026-12-01"]) {
      const { id } = await create({ title: "fatto", due_date });
      await setTaskDone(id, true);
    }
    const working = newTask({ title: "in corso", due_date: "2026-11-29" });
    const { id } = await create(working);
    await updateTask(id, { ...working, status: "in_progress" });

    const expected = [
      "l'anno scorso",
      "in corso",
      "ieri",
      "oggi, alta",
      "oggi",
    ];
    expect(await titles({ dueBy: "2026-12-01" })).toEqual(expected);
    expect(await titles({ dueBy: "2026-12-02" })).toEqual([
      ...expected,
      "domani",
    ]);
    expect(await titles({ dueBy: "2025-12-01" })).toEqual([]);
  });

  it("follows the day in Rome: at 23:00 UTC of 1 December it is already the 2nd", async () => {
    await create({ title: "2 dicembre", due_date: "2026-12-02" });
    const at = (iso: string) => titles({ dueBy: today(new Date(iso)) });
    expect(await at("2026-12-01T22:59:59.999Z")).toEqual([]);
    expect(await at("2026-12-01T23:00:00.000Z")).toEqual(["2 dicembre"]);
  });

  it("filters by area and priority, also by their absence", async () => {
    await create({ title: "studio", area_id: studio, priority: "high" });
    await seed({ title: "vecchia", area_id: archived, priority: "low" });
    await create({ title: "senza area", priority: "high" });
    await create({ title: "senza niente", area_id: studio });

    expect(await titles({ area: archived })).toEqual(["vecchia"]);
    expect(await titles({ area: "none" })).toEqual(["senza area"]);
    expect(await titles({ area: NO_ONE })).toEqual([]);
    expect(await titles({ priority: "high" })).toEqual([
      "studio",
      "senza area",
    ]);
    expect(await titles({ priority: "none" })).toEqual(["senza niente"]);
    expect(await titles({ area: studio, priority: "high" })).toEqual([
      "studio",
    ]);
  });
});

describe("areas", () => {
  it("lists them in the user's order, archived included", async () => {
    expect((await listAreas()).map(({ name }) => name)).toEqual([
      "Studio",
      "Vecchia",
    ]);
  });

  it("offers the active ones, and the current one even if archived", async () => {
    const areas = await listAreas();
    const names = (current?: string) =>
      selectableAreas(areas, current).map(({ name }) => name);
    expect(names()).toEqual(["Studio"]);
    expect(names(archived)).toEqual(["Studio", "Vecchia"]);
  });
});

describe("an archived area", () => {
  const refusal = { ok: false, reason: "archived_area" };
  const changes = (fields: Partial<NewTask> = {}) => ({
    ...newTask({ title: "Cambiato", ...fields }),
    status: "in_progress" as const,
  });

  it("cannot be given to a new task", async () => {
    expect(await createTask(newTask({ area_id: archived }))).toEqual(refusal);
    expect(await listTasks({ status: "all" })).toEqual([]);
  });

  it("cannot be given to a task without area, or with another one", async () => {
    for (const area_id of [null, studio]) {
      const task = await create({ area_id });
      expect(await updateTask(task.id, changes({ area_id: archived }))).toEqual(
        refusal,
      );
      expect(await getTask(task.id)).toEqual(task);
    }
  });

  it("is kept by the task that already has it, which can also leave it", async () => {
    const { id } = await seed({ area_id: archived });
    expect(await updateTask(id, changes({ area_id: archived }))).toMatchObject({
      ok: true,
      task: changes({ area_id: archived }),
    });
    await setTaskDone(id, true);
    expect(await getTask(id)).toMatchObject({
      status: "done",
      area_id: archived,
    });
    expect(await updateTask(id, changes({ area_id: studio }))).toMatchObject({
      ok: true,
    });
    // Once left, it cannot be taken back.
    expect(await updateTask(id, changes({ area_id: archived }))).toEqual(
      refusal,
    );
  });

  it("says that the task is gone, not that the area is archived", async () => {
    expect(await updateTask(NO_ONE, changes({ area_id: archived }))).toEqual({
      ok: false,
      reason: "not_found",
    });
  });
});

describe("other sessions", () => {
  it("see and change nothing: another user", async () => {
    const task = await create();
    session = other;
    expect(await listTasks({ status: "all" })).toEqual([]);
    expect(await getTask(task.id)).toBeNull();
    expect(
      await updateTask(task.id, { ...newTask(), status: "done" }),
    ).toMatchObject({ reason: "not_found" });
    await setTaskDone(task.id, true);
    expect(await skipTask(task.id, "Altrui")).toMatchObject({
      reason: "not_found",
    });
    expect(await deleteTask(task.id)).toBe(false);
    session = owner;
    expect(await getTask(task.id)).toEqual(task);
  });

  it("see and change nothing: the owner without the second factor (aal1)", async () => {
    const task = await create();
    session = ownerAal1;
    expect(await listTasks({ status: "all" })).toEqual([]);
    expect(await listAreas()).toEqual([]);
    expect(await getTask(task.id)).toBeNull();
    await expect(createTask(newTask())).rejects.toThrow("(42501)");
    await setTaskDone(task.id, true);
    expect(await skipTask(task.id, null)).toMatchObject({
      reason: "not_found",
    });
    expect(await deleteTask(task.id)).toBe(false);
    session = owner;
    expect(await getTask(task.id)).toEqual(task);
  });
});
