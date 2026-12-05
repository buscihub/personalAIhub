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

// Task 1.3: the server actions of the notes. The real requireAal2() over a fake auth client, and a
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
  createNote: vi.fn(),
  updateNote: vi.fn(),
  setNoteStatus: vi.fn(),
  deleteNote: vi.fn(),
};
vi.mock("@/lib/modules/organizzazione/notes/repository", () => repository);

const { refresh } = await import("next/cache");
const { redirect } = await import("next/navigation");
const actions = await import("@/app/(organizzazione)/note/actions");

const ID = "3f2b1c00-0000-4000-8000-000000000001";
const AREA = "3f2b1c00-0000-4000-8000-000000000002";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const fields = {
  title: " Libro ",
  body: "",
  url: "https://example.com",
  area_id: AREA,
  kind: "resource",
};
const values = { ...fields, title: "Libro", body: null };
const note = { id: ID, title: "Libro" };

// A valid request for each action.
const requests = {
  createNoteAction: formData(fields),
  updateNoteAction: formData({ ...fields, id: ID, status: "abandoned" }),
  abandonNoteAction: formData({ id: ID, reason: "Non serve" }),
  activateNoteAction: formData({ id: ID }),
  deleteNoteAction: formData({ id: ID }),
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
  repository.createNote.mockResolvedValue({ ok: true, note });
  repository.updateNote.mockResolvedValue({ ok: true, note });
  repository.deleteNote.mockResolvedValue(true);
  repository.setNoteStatus.mockResolvedValue({ ok: true });
});

describe.each(names)("%s", (name) => {
  const run = () => actions[name](requests[name]);

  it("refuses aal1: to the code, and no work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/verify?next=%2Fnote");
    expectNoWork();
  });

  it("refuses aal1 without a factor: to the enrollment", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe("/mfa/enroll?next=%2Fnote");
    expectNoWork();
  });

  it("refuses an anonymous call", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(run)).toBe("/login");
    expectNoWork();
  });
});

describe("createNoteAction", () => {
  it("creates the note and refreshes the page", async () => {
    expect(await actions.createNoteAction(requests.createNoteAction)).toEqual({
      saved: note,
    });
    expect(repository.createNote).toHaveBeenCalledWith(values);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("needs a kind of the notes", async () => {
    for (const kind of ["abandoned", "", "todo"]) {
      expect(
        await actions.createNoteAction(formData({ ...fields, kind })),
      ).toEqual({ fieldErrors: { kind: expect.any(String) } });
    }
    const noKind = formData(fields);
    noKind.delete("kind");
    expect(await actions.createNoteAction(noKind)).toEqual({
      fieldErrors: { kind: expect.any(String) },
    });
    expectNoWork();
  });

  it("always starts a note active: a status sent along is ignored", async () => {
    await actions.createNoteAction(
      formData({ ...fields, status: "abandoned" }),
    );
    expect(repository.createNote).toHaveBeenCalledWith(values);
  });

  it("says what is wrong, field by field", async () => {
    expect(
      await actions.createNoteAction(
        formData({ ...fields, title: " ", url: "javascript:alert(1)" }),
      ),
    ).toEqual({
      fieldErrors: {
        title: "Scrivi un titolo.",
        url: "Scrivi un link completo, che inizi con http:// o https://.",
      },
    });
    expectNoWork();
  });

  it("says that the area is gone", async () => {
    repository.createNote.mockResolvedValue({
      ok: false,
      reason: "unknown_area",
    });
    const state = await actions.createNoteAction(requests.createNoteAction);
    expect(state.fieldErrors?.area_id).toMatch(/non esiste più/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the area is archived", async () => {
    repository.createNote.mockResolvedValue({
      ok: false,
      reason: "archived_area",
    });
    const state = await actions.createNoteAction(requests.createNoteAction);
    expect(state.fieldErrors?.area_id).toMatch(/è archiviata/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lets a database failure through (the form turns it into a message)", async () => {
    repository.createNote.mockRejectedValue(new Error("down"));
    await expect(
      actions.createNoteAction(requests.createNoteAction),
    ).rejects.toThrow("down");
  });
});

describe("updateNoteAction", () => {
  it("saves every field and refreshes the page", async () => {
    expect(await actions.updateNoteAction(requests.updateNoteAction)).toEqual({
      saved: note,
    });
    expect(repository.updateNote).toHaveBeenCalledWith(ID, {
      ...values,
      status: "abandoned",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["unknown_area", /non esiste più/],
    ["archived_area", /è archiviata/],
  ])("says on the field why the area is refused: %s", async (reason, text) => {
    repository.updateNote.mockResolvedValue({ ok: false, reason });
    const state = await actions.updateNoteAction(requests.updateNoteAction);
    expect(state.fieldErrors?.area_id).toMatch(text);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the note is gone", async () => {
    repository.updateNote.mockResolvedValue({ ok: false, reason: "not_found" });
    const state = await actions.updateNoteAction(requests.updateNoteAction);
    expect(state.error).toMatch(/non esiste più/);
  });

  // Task 1.13: Abbandonata from an old page, for a note made active again meanwhile.
  it("says that the status changed meanwhile, and refreshes nothing", async () => {
    repository.updateNote.mockResolvedValue({
      ok: false,
      reason: "not_allowed",
    });
    const state = await actions.updateNoteAction(requests.updateNoteAction);
    expect(state.error).toMatch(/è cambiato nel frattempo/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refuses a status that notes no longer have", async () => {
    const state = await actions.updateNoteAction(
      formData({ ...fields, id: ID, status: "archived" }),
    );
    expect(state.fieldErrors?.status).toEqual(expect.any(String));
    expectNoWork();
  });

  it("refuses an id that is not one", async () => {
    const state = await actions.updateNoteAction(
      formData({ ...fields, id: "1", status: "abandoned" }),
    );
    expect(state.error).toMatch(/non esiste più/);
    expectNoWork();
  });
});

// Task 1.13 (ADR-0015, ADR-0016).
describe("abandonNoteAction", () => {
  it("abandons with the reason, trimmed, and refreshes the page", async () => {
    expect(
      await actions.abandonNoteAction(
        formData({ id: ID, reason: " Non serve\r\npiù " }),
      ),
    ).toEqual({ error: null });
    expect(repository.setNoteStatus).toHaveBeenCalledWith(ID, {
      status: "abandoned",
      reason: "Non serve\npiù",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("abandons without a reason: blank, or no field at all", async () => {
    await actions.abandonNoteAction(formData({ id: ID, reason: "  " }));
    await actions.abandonNoteAction(formData({ id: ID }));
    for (const call of repository.setNoteStatus.mock.calls)
      expect(call).toEqual([ID, { status: "abandoned", reason: null }]);
  });

  it("says that the note is no longer active, and refreshes nothing", async () => {
    repository.setNoteStatus.mockResolvedValue({
      ok: false,
      reason: "not_allowed",
    });
    expect(
      (await actions.abandonNoteAction(requests.abandonNoteAction)).error,
    ).toMatch(/non è più attiva/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says that the note is gone", async () => {
    repository.setNoteStatus.mockResolvedValue({
      ok: false,
      reason: "not_found",
    });
    expect(
      (await actions.abandonNoteAction(requests.abandonNoteAction)).error,
    ).toMatch(/non esiste più/);
  });

  it("refuses an id that is not one", async () => {
    expect(
      (await actions.abandonNoteAction(formData({ id: "x", reason: "" })))
        .error,
    ).toMatch(/non esiste più/);
    expectNoWork();
  });
});

describe("activateNoteAction", () => {
  it("makes the note active and refreshes the page", async () => {
    await actions.activateNoteAction(requests.activateNoteAction);
    expect(repository.setNoteStatus).toHaveBeenCalledWith(ID, {
      status: "active",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("ignores a reason sent along: it goes only with Abbandonata", async () => {
    await actions.activateNoteAction(formData({ id: ID, reason: "x" }));
    expect(repository.setNoteStatus).toHaveBeenCalledWith(ID, {
      status: "active",
    });
  });

  it("refreshes the page when nothing changed (changed meanwhile)", async () => {
    repository.setNoteStatus.mockResolvedValue({
      ok: false,
      reason: "not_allowed",
    });
    await expect(
      actions.activateNoteAction(requests.activateNoteAction),
    ).resolves.toBeUndefined();
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("writes nothing for an id that is not one", async () => {
    await actions.activateNoteAction(formData({ id: "x" }));
    expect(repository.setNoteStatus).not.toHaveBeenCalled();
  });
});

describe("deleteNoteAction", () => {
  it("deletes, then replaces the page with the list", async () => {
    expect(
      await redirectTarget(() =>
        actions.deleteNoteAction(requests.deleteNoteAction),
      ),
    ).toBe("/note");
    expect(repository.deleteNote).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/note", "replace");
  });

  it("says that the note is already gone", async () => {
    repository.deleteNote.mockResolvedValue(false);
    expect(
      (await actions.deleteNoteAction(requests.deleteNoteAction)).error,
    ).toMatch(/non esiste più/);
    expect(redirect).not.toHaveBeenCalled();
  });
});
