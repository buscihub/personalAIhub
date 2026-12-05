import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNVERIFIED_TOTP,
  VERIFIED_TOTP,
  claimsAnswer,
  factorsAnswer,
  fakeRedirect,
  fakeSupabaseAuth,
  redirectTarget,
} from "@/tests/helpers/next-mocks";

// Task 1.2: the server actions of the tasks. The real requireAal2() over a fake auth client, and a
// fake repository: what reaches it, and that nothing does without aal2.

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(fakeRedirect),
  RedirectType: { push: "push", replace: "replace" },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));
const repository = {
  createTask: vi.fn(),
  updateTask: vi.fn(),
  setTaskDone: vi.fn(),
  deleteTask: vi.fn(),
  skipTask: vi.fn(),
  resumeTask: vi.fn(),
};
vi.mock("@/lib/modules/organizzazione/tasks/repository", () => repository);

const { refresh } = await import("next/cache");
const { redirect } = await import("next/navigation");
const actions = await import("@/app/(organizzazione)/task/actions");

const ID = "3f2b1c00-0000-4000-8000-000000000001";
const AREA = "3f2b1c00-0000-4000-8000-000000000002";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const fields = {
  title: " Ripassare ",
  notes: "",
  priority: "high",
  due_date: "2026-12-31",
  area_id: AREA,
  status: "in_progress",
};
const values = { ...fields, title: "Ripassare", notes: null };
const task = { id: ID, title: "Ripassare" };

// A valid request for each action.
const requests = {
  createTaskAction: formData(fields),
  updateTaskAction: formData({ ...fields, id: ID, status: "done" }),
  setTaskDoneAction: formData({ id: ID, done: "true" }),
  deleteTaskAction: formData({ id: ID }),
  skipTaskAction: formData({ id: ID, reason: "Non serve" }),
  resumeTaskAction: formData({ id: ID }),
};
const names = Object.keys(requests) as (keyof typeof requests)[];

const expectNoWork = () => {
  for (const method of Object.values(repository))
    expect(method).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(fakeRedirect);
  auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
  repository.createTask.mockResolvedValue({ ok: true, task });
  repository.updateTask.mockResolvedValue({ ok: true, task });
  repository.deleteTask.mockResolvedValue(true);
  repository.skipTask.mockResolvedValue({ ok: true });
  repository.resumeTask.mockResolvedValue({ ok: true });
});

describe.each(names)("%s", (name) => {
  const run = () => actions[name](requests[name]);

  it("refuses aal1: to the code, and no work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/verify?next=%2Ftask");
    expectNoWork();
  });

  it("refuses aal1 without a factor: to the enrollment", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/enroll?next=%2Ftask");
    expectNoWork();
  });

  it("refuses an anonymous call", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(run)).toBe("/login");
    expectNoWork();
  });
});

describe("createTaskAction", () => {
  it("creates the task and refreshes the page", async () => {
    expect(await actions.createTaskAction(requests.createTaskAction)).toEqual({
      saved: task,
    });
    expect(repository.createTask).toHaveBeenCalledWith(values);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("starts a task only as to do or in progress", async () => {
    for (const status of ["done", "", "archived"]) {
      expect(
        await actions.createTaskAction(formData({ ...fields, status })),
      ).toEqual({ fieldErrors: { status: expect.any(String) } });
    }
    const noStatus = formData(fields);
    noStatus.delete("status");
    expect(await actions.createTaskAction(noStatus)).toEqual({
      fieldErrors: { status: expect.any(String) },
    });
    expectNoWork();
  });

  it("says what is wrong, field by field", async () => {
    expect(
      await actions.createTaskAction(
        formData({ ...fields, title: " ", due_date: "2026-02-30" }),
      ),
    ).toEqual({
      fieldErrors: { title: "Scrivi un titolo.", due_date: "Data non valida." },
    });
    expectNoWork();
  });

  it("says that the area is gone", async () => {
    repository.createTask.mockResolvedValue({
      ok: false,
      reason: "unknown_area",
    });
    const state = await actions.createTaskAction(requests.createTaskAction);
    expect(state.fieldErrors?.area_id).toMatch(/non esiste più/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the area is archived", async () => {
    repository.createTask.mockResolvedValue({
      ok: false,
      reason: "archived_area",
    });
    const state = await actions.createTaskAction(requests.createTaskAction);
    expect(state.fieldErrors?.area_id).toMatch(/è archiviata/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lets a database failure through (the form turns it into a message)", async () => {
    repository.createTask.mockRejectedValue(new Error("down"));
    await expect(
      actions.createTaskAction(requests.createTaskAction),
    ).rejects.toThrow("down");
  });
});

describe("updateTaskAction", () => {
  it("saves every field and refreshes the page", async () => {
    expect(await actions.updateTaskAction(requests.updateTaskAction)).toEqual({
      saved: task,
    });
    expect(repository.updateTask).toHaveBeenCalledWith(ID, {
      ...values,
      status: "done",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["unknown_area", /non esiste più/],
    ["archived_area", /è archiviata/],
  ])("says on the field why the area is refused: %s", async (reason, text) => {
    repository.updateTask.mockResolvedValue({ ok: false, reason });
    const state = await actions.updateTaskAction(requests.updateTaskAction);
    expect(state.fieldErrors?.area_id).toMatch(text);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the task is gone", async () => {
    repository.updateTask.mockResolvedValue({ ok: false, reason: "not_found" });
    const state = await actions.updateTaskAction(requests.updateTaskAction);
    expect(state.error).toMatch(/non esiste più/);
  });

  it("says that the status changed meanwhile, and refreshes nothing", async () => {
    repository.updateTask.mockResolvedValue({
      ok: false,
      reason: "not_allowed",
    });
    const state = await actions.updateTaskAction(requests.updateTaskAction);
    expect(state.error).toMatch(/è cambiato nel frattempo/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refuses an id that is not one", async () => {
    const state = await actions.updateTaskAction(
      formData({ ...fields, id: "1", status: "done" }),
    );
    expect(state.error).toMatch(/non esiste più/);
    expectNoWork();
  });
});

describe("setTaskDoneAction", () => {
  it("sets the state it was given", async () => {
    await actions.setTaskDoneAction(formData({ id: ID, done: "false" }));
    expect(repository.setTaskDone).toHaveBeenCalledWith(ID, false);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes the list when the task cannot be completed (skipped meanwhile)", async () => {
    repository.setTaskDone.mockResolvedValue({
      ok: false,
      reason: "not_allowed",
    });
    await expect(
      actions.setTaskDoneAction(formData({ id: ID, done: "true" })),
    ).resolves.toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("writes nothing for a request it cannot read", async () => {
    await actions.setTaskDoneAction(formData({ id: ID, done: "maybe" }));
    expect(repository.setTaskDone).not.toHaveBeenCalled();
  });
});

describe("deleteTaskAction", () => {
  it("deletes, then replaces the page with the list", async () => {
    expect(
      await redirectTarget(() =>
        actions.deleteTaskAction(requests.deleteTaskAction),
      ),
    ).toBe("/task");
    expect(repository.deleteTask).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/task", "replace");
  });

  it("says that the task is already gone", async () => {
    repository.deleteTask.mockResolvedValue(false);
    expect(
      (await actions.deleteTaskAction(requests.deleteTaskAction)).error,
    ).toMatch(/non esiste più/);
    expect(redirect).not.toHaveBeenCalled();
  });
});

// Task 1.12 (ADR-0015).
describe("skipTaskAction", () => {
  it("skips with the reason, trimmed, and refreshes the page", async () => {
    expect(
      await actions.skipTaskAction(formData({ id: ID, reason: " Non serve " })),
    ).toEqual({ error: null });
    expect(repository.skipTask).toHaveBeenCalledWith(ID, "Non serve");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("skips without a reason", async () => {
    await actions.skipTaskAction(formData({ id: ID, reason: "  " }));
    expect(repository.skipTask).toHaveBeenCalledWith(ID, null);
  });

  it("says that the task is no longer open, and refreshes nothing", async () => {
    repository.skipTask.mockResolvedValue({ ok: false, reason: "not_allowed" });
    expect(
      (await actions.skipTaskAction(requests.skipTaskAction)).error,
    ).toMatch(/non è più aperto/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the task is gone", async () => {
    repository.skipTask.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(
      (await actions.skipTaskAction(requests.skipTaskAction)).error,
    ).toMatch(/non esiste più/);
  });

  it("refuses an id that is not one", async () => {
    expect(
      (await actions.skipTaskAction(formData({ id: "x", reason: "" }))).error,
    ).toMatch(/non esiste più/);
    expectNoWork();
  });
});

describe("resumeTaskAction", () => {
  it("resumes and refreshes the page", async () => {
    await actions.resumeTaskAction(requests.resumeTaskAction);
    expect(repository.resumeTask).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("writes nothing for an id that is not one", async () => {
    await actions.resumeTaskAction(formData({ id: "x" }));
    expect(repository.resumeTask).not.toHaveBeenCalled();
  });
});
