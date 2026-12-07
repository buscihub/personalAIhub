import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Task 1.4: the draft of the capture, in a browser with a storage that works, is full or is blocked.

const KEY = "hub.inbox.draft";

type Storage = Map<string, string>;
let storage: Storage;
let refusesWrites: boolean;
let blocked: boolean;
let onStorage: Set<() => void>;

// Each test loads the module again, as a new page does.
const loadPage = async () => {
  vi.resetModules();
  return import("@/lib/modules/organizzazione/inbox/draft");
};

beforeEach(() => {
  storage = new Map();
  refusesWrites = false;
  blocked = false;
  onStorage = new Set();
  vi.stubGlobal("window", {
    get localStorage() {
      if (blocked) throw new DOMException("blocked", "SecurityError");
      return {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (refusesWrites)
            throw new DOMException("full", "QuotaExceededError");
          storage.set(key, value);
        },
        removeItem: (key: string) => storage.delete(key),
      };
    },
    addEventListener: (type: string, listener: () => void) => {
      if (type === "storage") onStorage.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === "storage") onStorage.delete(listener);
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

const stored = () => JSON.parse(storage.get(KEY) ?? "null");

describe("a draft", () => {
  it("is stored at every change, with the same id", async () => {
    const draft = await loadPage();
    const first = draft.saveDraft("l");
    const second = draft.saveDraft("latte");
    expect(second).toEqual({ id: first!.id, text: "latte" });
    expect(stored()).toEqual(second);
  });

  it("survives the page: text and id", async () => {
    const saved = (await loadPage()).saveDraft("latte");
    const reloaded = await loadPage();
    expect(reloaded.readDraft()).toEqual(saved);
    expect(reloaded.draftText()).toBe("latte");
    expect(reloaded.saveDraft("latte e pane")!.id).toBe(saved!.id);
  });

  it("is gone when the field is emptied: the next one has another id", async () => {
    const draft = await loadPage();
    const first = draft.saveDraft("latte");
    expect(draft.saveDraft("")).toBeNull();
    expect(storage.size).toBe(0);
    expect(draft.saveDraft("pane")!.id).not.toBe(first!.id);
  });

  it.each(["{", "null", "1", '{"id":1,"text":"a"}', '{"id":"a"}'])(
    "ignores what it cannot read (%s)",
    async (value) => {
      storage.set(KEY, value);
      const draft = await loadPage();
      expect(draft.readDraft()).toBeNull();
      expect(draft.draftText()).toBe("");
      expect(draft.saveDraft("latte")!.text).toBe("latte");
    },
  );

  it("is shared by the tabs, which hear of it", async () => {
    const one = await loadPage();
    const heard = vi.fn();
    const unsubscribe = one.subscribeToDraft(heard);
    const two = await loadPage();
    const saved = two.saveDraft("latte");
    onStorage.forEach((listener) => listener());
    expect(heard).toHaveBeenCalledOnce();
    expect(one.readDraft()).toEqual(saved);

    unsubscribe();
    one.saveDraft("pane");
    expect(onStorage.size).toBe(0);
    expect(heard).toHaveBeenCalledOnce();
  });
});

// The same rules wherever the draft is kept.
describe.each([
  ["works", () => {}],
  ["is full", () => void (refusesWrites = true)],
  ["is blocked", () => void (blocked = true)],
])("when the storage %s", (_, arrange) => {
  beforeEach(arrange);

  it("keeps text and id while the page is open, and tells the field", async () => {
    const draft = await loadPage();
    const heard = vi.fn();
    draft.subscribeToDraft(heard);
    const first = draft.saveDraft("latte");
    const second = draft.saveDraft("latte e pane");
    expect(second!.id).toBe(first!.id);
    expect(draft.readDraft()).toEqual(second);
    expect(draft.draftText()).toBe("latte e pane");
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("is gone once saved", async () => {
    const draft = await loadPage();
    draft.settleDraft(draft.saveDraft("latte")!);
    expect(draft.readDraft()).toBeNull();
    expect(storage.size).toBe(0);
  });

  it("keeps what was written while it was being saved, as another item", async () => {
    const draft = await loadPage();
    const sent = draft.saveDraft("latte")!;
    draft.saveDraft("latte e pane");
    draft.settleDraft(sent);
    expect(draft.draftText()).toBe("latte e pane");
    expect(draft.readDraft()!.id).not.toBe(sent.id);
  });

  it("leaves alone a draft that is not the one saved", async () => {
    const draft = await loadPage();
    const sent = draft.saveDraft("latte")!;
    draft.saveDraft("");
    const next = draft.saveDraft("latte");
    draft.settleDraft(sent);
    expect(draft.readDraft()).toEqual(next);
  });

  it("is gone at logout", async () => {
    const draft = await loadPage();
    draft.saveDraft("latte");
    draft.clearDraft();
    expect(draft.readDraft()).toBeNull();
    expect(storage.size).toBe(0);
  });
});

describe("a storage that fills up", () => {
  it("does not bring back an older text, nor after it has room again", async () => {
    const draft = await loadPage();
    const first = draft.saveDraft("latte")!;
    refusesWrites = true;
    draft.saveDraft("latte e pane");
    expect(draft.readDraft()).toEqual({ id: first.id, text: "latte e pane" });

    refusesWrites = false;
    draft.saveDraft("latte e pane e uova");
    expect(stored()).toEqual({ id: first.id, text: "latte e pane e uova" });
    expect(draft.readDraft()).toEqual(stored());
  });

  it("leaves no older text behind once saved", async () => {
    const draft = await loadPage();
    draft.saveDraft("latte");
    refusesWrites = true;
    draft.settleDraft(draft.saveDraft("latte e pane")!);
    expect(draft.readDraft()).toBeNull();
    expect(storage.size).toBe(0);
  });
});
