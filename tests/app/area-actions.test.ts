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

// Tasks 1.7 and 1.10: the server actions of the areas. The real requireAal2() over a fake auth client, and a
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
  createArea: vi.fn(),
  updateArea: vi.fn(),
  moveArea: vi.fn(),
  setAreaArchived: vi.fn(),
  deleteArea: vi.fn(),
};
vi.mock("@/lib/core/areas", () => repository);
// What the delete asks the modules, to say why an area cannot go.
const counts = { countTasksInArea: vi.fn(), countNotesInArea: vi.fn() };
vi.mock("@/lib/modules/organizzazione/tasks/repository", () => ({
  countTasksInArea: counts.countTasksInArea,
}));
vi.mock("@/lib/modules/organizzazione/notes/repository", () => ({
  countNotesInArea: counts.countNotesInArea,
}));

const { refresh } = await import("next/cache");
const { redirect } = await import("next/navigation");
const actions = await import("@/app/(organizzazione)/aree/actions");

const ID = "3f2b1c00-0000-4000-8000-000000000001";
const OLD = { id: "3f2b1c00-0000-4000-8000-000000000002", name: "Viaggi" };

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const fields = { name: " Viaggi ", emoji: "✈️", color: "" };
const values = { name: "Viaggi", emoji: "✈️", color: null };
const area = { id: ID, ...values, archived: false, updated_at: "now" };

// A valid request for each action.
const requests = {
  createAreaAction: formData(fields),
  updateAreaAction: formData({ ...fields, id: ID }),
  moveAreaAction: formData({ id: ID, direction: "up" }),
  archiveAreaAction: formData({ id: ID }),
  restoreAreaAction: formData({ id: ID }),
  deleteAreaAction: formData({ id: ID }),
};
const names = Object.keys(requests) as (keyof typeof requests)[];

const expectNoWork = () => {
  for (const method of [...Object.values(repository), ...Object.values(counts)])
    expect(method).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(fakeRedirect);
  auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
  repository.createArea.mockResolvedValue({ ok: true, area });
  repository.updateArea.mockResolvedValue({ ok: true, area });
  repository.setAreaArchived.mockResolvedValue(true);
  repository.deleteArea.mockResolvedValue({ ok: true });
});

it("there is an action for each thing one can do", () => {
  expect(Object.keys(actions).sort()).toEqual([...names].sort());
});

describe.each(names)("%s", (name) => {
  const run = () => actions[name](requests[name]);

  it("refuses aal1: to the code, and no work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/verify?next=%2Faree");
    expectNoWork();
  });

  it("refuses aal1 without a factor: to the enrollment", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/enroll?next=%2Faree");
    expectNoWork();
  });

  it("refuses an anonymous call", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(run)).toBe("/login");
    expectNoWork();
  });
});

describe("createAreaAction", () => {
  it("creates the area as it was chosen, nothing added", async () => {
    expect(await actions.createAreaAction(requests.createAreaAction)).toEqual({
      saved: { id: ID, title: "Viaggi" },
    });
    expect(repository.createArea).toHaveBeenCalledWith(values);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does not put the proposals in place of fields left empty", async () => {
    await actions.createAreaAction(formData({ ...fields, emoji: "" }));
    expect(repository.createArea).toHaveBeenCalledWith({
      ...values,
      emoji: null,
    });
  });

  it("says what is wrong, field by field", async () => {
    expect(
      await actions.createAreaAction(
        formData({ name: " ", emoji: "no", color: "pink" }),
      ),
    ).toEqual({
      fieldErrors: {
        name: "Scrivi un nome.",
        emoji: "Scegli una sola emoji, oppure lascia vuoto.",
        color: "Scelta non valida.",
      },
    });
    expectNoWork();
  });

  it("lets a database failure through (the form turns it into a message)", async () => {
    repository.createArea.mockRejectedValue(new Error("down"));
    await expect(
      actions.createAreaAction(requests.createAreaAction),
    ).rejects.toThrow("down");
  });
});

describe.each(["createAreaAction", "updateAreaAction"] as const)(
  "%s, a name in use",
  (name) => {
    const refuse = (archived: unknown) => {
      const refusal = { ok: false, reason: "name_taken", archived };
      repository.createArea.mockResolvedValue(refusal);
      repository.updateArea.mockResolvedValue(refusal);
      return actions[name](requests[name]);
    };
    const fieldErrors = { name: "C'è già un'area con questo nome." };

    it("by an active area: only says it", async () => {
      expect(await refuse(null)).toEqual({ fieldErrors });
      expect(refresh).not.toHaveBeenCalled();
    });

    it("by an archived one: gives it, to be proposed; restores nothing by itself", async () => {
      expect(await refuse(OLD)).toEqual({ fieldErrors, archived: OLD });
      expect(repository.setAreaArchived).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });
  },
);

describe("updateAreaAction", () => {
  it("saves every field and refreshes the page", async () => {
    expect(await actions.updateAreaAction(requests.updateAreaAction)).toEqual({
      saved: { id: ID, title: "Viaggi" },
    });
    expect(repository.updateArea).toHaveBeenCalledWith(ID, values);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says that there is no such area", async () => {
    repository.updateArea.mockResolvedValue({ ok: false, reason: "not_found" });
    const state = await actions.updateAreaAction(requests.updateAreaAction);
    expect(state.error).toMatch(/non esiste più/);
  });

  it("refuses an id that is not one", async () => {
    const state = await actions.updateAreaAction(
      formData({ ...fields, id: "1" }),
    );
    expect(state.error).toMatch(/non esiste più/);
    expectNoWork();
  });
});

describe("moveAreaAction", () => {
  it("moves and says where the area is now", async () => {
    const moved = { name: "Viaggi", position: 1, total: 3 };
    repository.moveArea.mockResolvedValue(moved);
    expect(await actions.moveAreaAction(requests.moveAreaAction)).toEqual({
      moved,
    });
    expect(repository.moveArea).toHaveBeenCalledWith(ID, "up");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("an area that is not in the list any more: says it, and shows the list", async () => {
    repository.moveArea.mockResolvedValue(null);
    const state = await actions.moveAreaAction(requests.moveAreaAction);
    expect(state.error).toMatch(/non è più tra le attive/);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("lets a failure halfway through (the list turns it into a message)", async () => {
    repository.moveArea.mockRejectedValue(new Error("down"));
    await expect(
      actions.moveAreaAction(requests.moveAreaAction),
    ).rejects.toThrow("down");
  });

  it.each([
    { id: ID, direction: "left" },
    { id: "1", direction: "up" },
  ])("moves nothing for %j", async (input) => {
    const state = await actions.moveAreaAction(formData(input));
    expect(state.error).toBeTruthy();
    expect(repository.moveArea).not.toHaveBeenCalled();
  });
});

describe("archiveAreaAction and restoreAreaAction", () => {
  it("archives, then goes to the list", async () => {
    expect(
      await redirectTarget(() =>
        actions.archiveAreaAction(requests.archiveAreaAction),
      ),
    ).toBe("/aree");
    expect(repository.setAreaArchived).toHaveBeenCalledWith(ID, true);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("restores, and stays where one is", async () => {
    expect(await actions.restoreAreaAction(requests.restoreAreaAction)).toEqual(
      { error: null },
    );
    expect(repository.setAreaArchived).toHaveBeenCalledWith(ID, false);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each(["archiveAreaAction", "restoreAreaAction"] as const)(
    "%s says that there is no such area",
    async (name) => {
      repository.setAreaArchived.mockResolvedValue(false);
      expect((await actions[name](requests[name])).error).toMatch(
        /non esiste più/,
      );
      expect((await actions[name](formData({ id: "1" }))).error).toMatch(
        /non esiste più/,
      );
      expect(repository.setAreaArchived).toHaveBeenCalledOnce();
      expect(refresh).not.toHaveBeenCalled();
    },
  );
});

describe("deleteAreaAction", () => {
  const run = () => actions.deleteAreaAction(requests.deleteAreaAction);

  it("deletes, then replaces the page with the list", async () => {
    expect(await redirectTarget(run)).toBe("/aree");
    expect(repository.deleteArea).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/aree", "replace");
    // Nothing to explain: nothing is counted.
    expect(counts.countTasksInArea).not.toHaveBeenCalled();
    expect(counts.countNotesInArea).not.toHaveBeenCalled();
  });

  it.each([
    [{ tasks: 2, notes: 0 }, "è usata da 2 task."],
    [{ tasks: 0, notes: 1 }, "è usata da 1 nota."],
    [{ tasks: 1, notes: 3 }, "è usata da 1 task e 3 note."],
    // What used it went away between the refusal and the count.
    [{ tasks: 0, notes: 0 }, "è usata da task o note."],
  ])("an area in use (%j): says by what, and stays", async (use, text) => {
    repository.deleteArea.mockResolvedValue({ ok: false, reason: "in_use" });
    counts.countTasksInArea.mockResolvedValue(use.tasks);
    counts.countNotesInArea.mockResolvedValue(use.notes);
    expect(await run()).toEqual({
      error: `Non si può eliminare: ${text} Puoi archiviarla.`,
    });
    expect(counts.countTasksInArea).toHaveBeenCalledWith(ID);
    expect(counts.countNotesInArea).toHaveBeenCalledWith(ID);
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("says that the area is already gone", async () => {
    repository.deleteArea.mockResolvedValue({ ok: false, reason: "not_found" });
    expect((await run()).error).toMatch(/non esiste più/);
    expect(counts.countTasksInArea).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("refuses an id that is not one", async () => {
    expect(
      (await actions.deleteAreaAction(formData({ id: "1" }))).error,
    ).toMatch(/non esiste più/);
    expectNoWork();
  });

  it("lets a database failure through (the dialog turns it into a message)", async () => {
    repository.deleteArea.mockRejectedValue(new Error("down"));
    await expect(run()).rejects.toThrow("down");
  });

  it("lets a failure of the count through too", async () => {
    repository.deleteArea.mockResolvedValue({ ok: false, reason: "in_use" });
    counts.countTasksInArea.mockRejectedValue(new Error("down"));
    counts.countNotesInArea.mockResolvedValue(0);
    await expect(run()).rejects.toThrow("down");
    expect(refresh).not.toHaveBeenCalled();
  });
});
