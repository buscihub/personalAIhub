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

// Task 1.4: the server actions of the Inbox. The real requireAal2() over a fake auth client, and a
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
  captureItem: vi.fn(),
  updateItemText: vi.fn(),
  sortItemToTask: vi.fn(),
  sortItemToNote: vi.fn(),
  discardItem: vi.fn(),
  restoreItem: vi.fn(),
  deleteDiscardedItem: vi.fn(),
  returnTaskToInbox: vi.fn(),
  returnNoteToInbox: vi.fn(),
};
vi.mock("@/lib/modules/organizzazione/inbox/repository", () => repository);

const { refresh } = await import("next/cache");
const { redirect } = await import("next/navigation");
const actions = await import("@/app/(organizzazione)/inbox/actions");

const ID = "3f2b1c00-0000-4000-8000-000000000001";
const AREA = "3f2b1c00-0000-4000-8000-000000000002";
const NEW_ID = "3f2b1c00-0000-4000-8000-000000000003";

function formData(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const taskFields = {
  title: " Latte ",
  notes: "",
  priority: "high",
  due_date: "",
  area_id: AREA,
};
const noteFields = {
  title: " Latte ",
  body: "",
  url: "https://example.com",
  area_id: AREA,
};

// A valid request for each action, and where its session check comes back to.
const requests = {
  captureAction: formData({ id: ID, text: " Latte\r\ne pane " }),
  updateItemTextAction: formData({ id: ID, text: " Latte " }),
  sortToTaskAction: formData({ id: ID, ...taskFields }),
  sortToNoteAction: formData({ id: ID, ...noteFields }),
  discardItemAction: formData({ id: ID }),
  restoreItemAction: formData({ id: ID }),
  deleteItemAction: formData({ id: ID }),
  returnTaskToInboxAction: formData({ id: ID }),
  returnNoteToInboxAction: formData({ id: ID }),
};
const names = Object.keys(requests) as (keyof typeof requests)[];
// Where it is not the Inbox.
const pages: Partial<Record<keyof typeof requests, string>> = {
  restoreItemAction: "%2Finbox%2Fscartate",
  deleteItemAction: "%2Finbox%2Fscartate",
  returnTaskToInboxAction: "%2Ftask",
  returnNoteToInboxAction: "%2Fnote",
};
const backTo = (name: keyof typeof requests) => pages[name] ?? "%2Finbox";

const expectNoWork = () => {
  for (const method of Object.values(repository))
    expect(method).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(fakeRedirect);
  auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
  repository.updateItemText.mockResolvedValue(true);
  repository.sortItemToTask.mockResolvedValue({ ok: true, id: NEW_ID });
  repository.sortItemToNote.mockResolvedValue({ ok: true, id: NEW_ID });
  repository.deleteDiscardedItem.mockResolvedValue(true);
  repository.returnTaskToInbox.mockResolvedValue(true);
  repository.returnNoteToInbox.mockResolvedValue(true);
});

describe.each(names)("%s", (name) => {
  const run = () => actions[name](requests[name]);

  it("refuses aal1: to the code, and no work", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe(`/mfa/verify?next=${backTo(name)}`);
    expectNoWork();
  });

  it("refuses aal1 without a factor: to the enrollment", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(run)).toBe(`/mfa/enroll?next=${backTo(name)}`);
    expectNoWork();
  });

  it("refuses an anonymous call", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(run)).toBe("/login");
    expectNoWork();
  });
});

describe("captureAction", () => {
  it("saves the text under the id of the browser and refreshes the page", async () => {
    expect(await actions.captureAction(requests.captureAction)).toEqual({
      saved: true,
    });
    expect(repository.captureItem).toHaveBeenCalledWith({
      id: ID,
      text: "Latte\ne pane",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("saves the text even without an id that makes sense", async () => {
    expect(await actions.captureAction(formData({ text: "Latte" }))).toEqual({
      saved: true,
    });
    expect(repository.captureItem).toHaveBeenCalledWith({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      text: "Latte",
    });
  });

  it("says that there is nothing to save", async () => {
    expect(
      await actions.captureAction(formData({ id: ID, text: " \n" })),
    ).toEqual({ textError: "Scrivi qualcosa." });
    expectNoWork();
  });

  // Not "saved": the form keeps the draft and shows a message.
  it("lets a database failure through", async () => {
    repository.captureItem.mockRejectedValue(new Error("down"));
    await expect(actions.captureAction(requests.captureAction)).rejects.toThrow(
      "down",
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("updateItemTextAction", () => {
  it("saves the text and refreshes the page", async () => {
    expect(
      await actions.updateItemTextAction(requests.updateItemTextAction),
    ).toEqual({ saved: { id: ID, title: "Latte" } });
    expect(repository.updateItemText).toHaveBeenCalledWith(ID, "Latte");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refuses an empty text", async () => {
    expect(
      await actions.updateItemTextAction(formData({ id: ID, text: " " })),
    ).toEqual({ fieldErrors: { text: "Scrivi qualcosa." } });
    expectNoWork();
  });

  it("says that the item is not to be sorted any more", async () => {
    repository.updateItemText.mockResolvedValue(false);
    const state = await actions.updateItemTextAction(
      requests.updateItemTextAction,
    );
    expect(state.error).toMatch(/non è più da smistare/);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refuses an id that is not one", async () => {
    const state = await actions.updateItemTextAction(
      formData({ id: "1", text: "Latte" }),
    );
    expect(state.error).toMatch(/non è più da smistare/);
    expectNoWork();
  });
});

describe.each([
  {
    name: "sortToTaskAction",
    fields: taskFields,
    values: { ...taskFields, title: "Latte", notes: null, due_date: null },
    sort: repository.sortItemToTask,
  },
  {
    name: "sortToNoteAction",
    fields: noteFields,
    values: { ...noteFields, title: "Latte", body: null },
    sort: repository.sortItemToNote,
  },
] as const)("$name", ({ name, fields, values, sort }) => {
  it("sorts the item, then replaces the page with the Inbox", async () => {
    expect(await redirectTarget(() => actions[name](requests[name]))).toBe(
      "/inbox",
    );
    expect(sort).toHaveBeenCalledWith(ID, values);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/inbox", "replace");
  });

  it("says what is wrong, and sorts nothing", async () => {
    expect(
      await actions[name](formData({ ...fields, id: ID, title: " " })),
    ).toEqual({ fieldErrors: { title: "Scrivi un titolo." } });
    expectNoWork();
  });

  it("says that the item is not to be sorted any more", async () => {
    sort.mockResolvedValue({ ok: false, reason: "not_pending" });
    const state = await actions[name](requests[name]);
    expect(state.error).toMatch(/non è più da smistare/);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("says that the area is gone", async () => {
    sort.mockResolvedValue({ ok: false, reason: "unknown_area" });
    const state = await actions[name](requests[name]);
    expect(state.fieldErrors?.area_id).toMatch(/non esiste più/);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("says that the area is archived", async () => {
    sort.mockResolvedValue({ ok: false, reason: "archived_area" });
    const state = await actions[name](requests[name]);
    expect(state.fieldErrors?.area_id).toMatch(/è archiviata/);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("refuses an id that is not one", async () => {
    const state = await actions[name](formData({ ...fields, id: "1" }));
    expect(state.error).toMatch(/non è più da smistare/);
    expectNoWork();
  });
});

describe.each([
  ["discardItemAction", repository.discardItem],
  ["restoreItemAction", repository.restoreItem],
] as const)("%s", (name, method) => {
  it("does it and refreshes the page", async () => {
    await actions[name](requests[name]);
    expect(method).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("writes nothing for an id that is not one", async () => {
    await actions[name](formData({ id: "1" }));
    expect(method).not.toHaveBeenCalled();
  });
});

describe("deleteItemAction", () => {
  it("deletes and refreshes the page", async () => {
    expect(await actions.deleteItemAction(requests.deleteItemAction)).toEqual({
      error: null,
    });
    expect(repository.deleteDiscardedItem).toHaveBeenCalledWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says that the item is no longer among the discarded ones", async () => {
    repository.deleteDiscardedItem.mockResolvedValue(false);
    expect(
      (await actions.deleteItemAction(requests.deleteItemAction)).error,
    ).toMatch(/non è più tra le scartate/);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe.each([
  ["returnTaskToInboxAction", repository.returnTaskToInbox],
  ["returnNoteToInboxAction", repository.returnNoteToInbox],
] as const)("%s", (name, method) => {
  it("takes it back, then replaces the page with the Inbox", async () => {
    expect(await redirectTarget(() => actions[name](requests[name]))).toBe(
      "/inbox",
    );
    expect(method).toHaveBeenCalledExactlyOnceWith(ID);
    expect(refresh).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith("/inbox", "replace");
  });

  it("says that it cannot go back, and stays", async () => {
    method.mockResolvedValue(false);
    const { error } = await actions[name](requests[name]);
    expect(error).toMatch(/non si può riportare in Inbox/);
    expect(refresh).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([{}, { id: "" }, { id: "1" }])(
    "refuses an id that is not one: %j",
    async (fields) => {
      const { error } = await actions[name](formData(fields));
      expect(error).toMatch(/non si può riportare in Inbox/);
      expectNoWork();
    },
  );

  // Not "done": the dialog stays open with a generic message.
  it("lets a database failure through", async () => {
    method.mockRejectedValue(new Error("down"));
    await expect(actions[name](requests[name])).rejects.toThrow("down");
    expect(redirect).not.toHaveBeenCalled();
  });
});
