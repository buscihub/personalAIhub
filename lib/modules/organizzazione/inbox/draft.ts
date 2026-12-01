// The draft of the capture (§5.1): the text being written and the id it will be saved with, in the
// browser. One per device, in localStorage: it survives a reload, a lost connection and a session
// that ended. It goes away only when the server has the text (settleDraft) and at logout
// (clearDraft). The tabs share it: a change in one is seen by the others.
//
// Where localStorage cannot be used (blocked, full) the draft lives in the memory of the page: the
// field works the same, only a reload loses what was not saved.

export type Draft = { id: string; text: string };

export const DRAFT_KEY = "hub.inbox.draft";

// Set only while what is in localStorage is not the real draft, because it could not be written.
let inMemory: Draft | null = null;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function readDraft(): Draft | null {
  if (inMemory) return inMemory;
  try {
    return parseDraft(window.localStorage.getItem(DRAFT_KEY));
  } catch {
    return null;
  }
}

function parseDraft(stored: string | null): Draft | null {
  if (stored === null) return null;
  try {
    const { id, text } = JSON.parse(stored) as Partial<Draft>;
    return typeof id === "string" && typeof text === "string"
      ? { id, text }
      : null;
  } catch {
    return null;
  }
}

function writeDraft(draft: Draft): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    inMemory = null;
  } catch {
    inMemory = draft;
  }
  notify();
}

export function clearDraft(): void {
  inMemory = null;
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing could be stored there.
  }
  notify();
}

// The text changed. The id stays the same until the draft is saved or emptied: sending it again
// after a failure is the same item, not another one.
export function saveDraft(text: string): Draft | null {
  if (text === "") {
    clearDraft();
    return null;
  }
  const draft = { id: readDraft()?.id ?? crypto.randomUUID(), text };
  writeDraft(draft);
  return draft;
}

// The server has this draft. What was written meanwhile is another item, so it gets an id of its
// own: the old one is taken, and the server would have to find it another (see captureItem).
export function settleDraft({ id, text }: Draft): void {
  const current = readDraft();
  if (current?.id !== id) return;
  if (current.text === text) clearDraft();
  else writeDraft({ id: crypto.randomUUID(), text: current.text });
}

// For useSyncExternalStore. "storage" is fired by the other tabs only.
export function subscribeToDraft(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const draftText = () => readDraft()?.text ?? "";
