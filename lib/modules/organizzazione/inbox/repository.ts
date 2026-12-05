import { createHash } from "node:crypto";
import type { PostgrestError } from "@supabase/supabase-js";
import { isArchivedArea, type AreaRefusal } from "@/lib/core/areas";
import {
  FOREIGN_KEY_VIOLATION,
  UNIQUE_VIOLATION,
  databaseFailure,
} from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import type { NewNote } from "../notes/schema";
import type { NewTask } from "../tasks/schema";
import type { Capture } from "./schema";
import type { InboxItem } from "./values";

// Repository of the Inbox: the only code that touches `inbox_items` (rules 2 and 8). No filter by
// user here: RLS gives each session its own rows and nothing without aal2 (§3.4). An expected
// refusal is a result; anything else throws.
//
// Every write says which state it starts from (to be sorted, discarded) in its own condition: the
// database checks it on the row as it is at that moment, not as a page showed it before.

const COLUMNS = "id, text, updated_at";
const DISCARDED = "discarded";

// What is to be sorted, last captured first.
export async function listPendingItems(): Promise<InboxItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select(COLUMNS)
    .is("processed_at", null)
    .order("created_at", { ascending: false })
    .order("id");
  if (error) throw databaseFailure("inbox.listPending", error);
  return data;
}

// How many are to be sorted. No rows are read, and none are asked with HEAD: the answer to a HEAD
// has no body, so a failure would come without its code, or (404) not look like one.
export async function countPendingItems(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("inbox_items")
    .select("id", { count: "exact" })
    .is("processed_at", null)
    .limit(0);
  // Without a number it is a failure too: 0 would say that the Inbox is empty.
  if (error || count === null)
    throw databaseFailure("inbox.countPending", error);
  return count;
}

// Last discarded first.
export async function listDiscardedItems(): Promise<InboxItem[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select(COLUMNS)
    .eq("result_type", DISCARDED)
    .order("processed_at", { ascending: false })
    .order("id");
  if (error) throw databaseFailure("inbox.listDiscarded", error);
  return data;
}

// Null also for an item already sorted or discarded: there is nothing left to do with it here.
export async function getPendingItem(id: string): Promise<InboxItem | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select(COLUMNS)
    .eq("id", id)
    .is("processed_at", null)
    .maybeSingle();
  if (error) throw databaseFailure("inbox.getPending", error);
  return data;
}

// Saves a text under the id chosen by the browser. The same call may arrive more than once (the
// answer got lost, so it was sent again, maybe after correcting the text), also together, and the
// item may have moved on meanwhile. It never writes over an item that exists (§3.3): when this
// returns, the text has been saved, in an item of its own unless one already had it.
//
// Accepted: if the item was corrected in the list, sending the old text again adds it as a second
// item. Nothing here can tell that from a text corrected in the draft, and twice is better than lost.
export async function captureItem({ id, text }: Capture): Promise<void> {
  if (await insertItem({ id, text })) return;

  // The id is taken. With this very text, whatever became of the item, it had been saved.
  if ((await textOfItem(id)) === text) return;

  // With another one, or it cannot be seen (deleted a moment ago, or of someone else): a new item.
  // Its id always comes out the same, so the third time finds what the second one saved.
  const ownId = idOfText(id, text);
  if (await insertItem({ id: ownId, text })) return;

  // That id belongs to this text alone: an item there had it, even if it was corrected since.
  if ((await textOfItem(ownId)) !== null) return;

  // Taken by a row that cannot be seen either. Any id: at worst the text is there twice.
  await insertItem({ text });
}

// A uuid made from the id of a draft and its text: the same two always give the same one. Version 8
// is the one for a content the standard leaves free (RFC 9562).
function idOfText(id: string, text: string): string {
  const bytes = createHash("sha256")
    // An id has no line breaks, so where it ends is certain. Postgres ignores its case.
    .update(`${id.toLowerCase()}\n${text}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

// Whatever its state. Null if there is none, or it cannot be seen.
async function textOfItem(id: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select("text")
    .eq("id", id)
    .maybeSingle();
  if (error) throw databaseFailure("inbox.capture", error);
  return data?.text ?? null;
}

// False if the id is taken.
async function insertItem(item: Partial<Capture> & { text: string }) {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("inbox_items").insert(item);
  if (error?.code === UNIQUE_VIOLATION) return false;
  if (error) throw databaseFailure("inbox.insert", error);
  return true;
}

// False if the item is not to be sorted any more.
export async function updateItemText(
  id: string,
  text: string,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .update({ text })
    .eq("id", id)
    .is("processed_at", null)
    .select("id");
  if (error) throw databaseFailure("inbox.updateText", error);
  return data.length > 0;
}

// An item that is gone, sorted or already discarded is left as it is.
export async function discardItem(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("inbox_items")
    // "now" is an input Postgres understands: the instant of the database, as in the sorting.
    .update({ processed_at: "now", result_type: DISCARDED })
    .eq("id", id)
    .is("processed_at", null);
  if (error) throw databaseFailure("inbox.discard", error);
}

// Back to be sorted. Only a discarded item: what was sorted became something else.
export async function restoreItem(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("inbox_items")
    .update({ processed_at: null, result_type: null })
    .eq("id", id)
    .eq("result_type", DISCARDED);
  if (error) throw databaseFailure("inbox.restore", error);
}

// False if there was nothing to delete: only a discarded item can be.
export async function deleteDiscardedItem(id: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .delete()
    .eq("id", id)
    .eq("result_type", DISCARDED)
    .select("id");
  if (error) throw databaseFailure("inbox.delete", error);
  return data.length > 0;
}

export type SortResult =
  // The id of the new task or note.
  | { ok: true; id: string }
  // not_pending: already sorted or discarded, or gone. Nothing was created.
  | { ok: false; reason: AreaRefusal | "not_pending" };

// The error of the functions of the migration inbox_items: for the sorting, the item is not to be
// sorted; for the way back, the task or the note cannot go back.
const CONFLICT = "PT409";

// One call, one transaction (ADR-0011): the task and the mark on the item, or nothing.
export async function sortItemToTask(
  id: string,
  task: NewTask,
): Promise<SortResult> {
  if (await isArchivedArea(task.area_id))
    return { ok: false, reason: "archived_area" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("sort_inbox_item_to_task", {
    p_item_id: id,
    p_title: task.title,
    // Left out, not null: the default of the function is null.
    p_notes: task.notes ?? undefined,
    p_priority: task.priority ?? undefined,
    p_due_date: task.due_date ?? undefined,
    p_area_id: task.area_id ?? undefined,
  });
  return error ? sortRefusal(error) : { ok: true, id: data };
}

export async function sortItemToNote(
  id: string,
  note: NewNote,
): Promise<SortResult> {
  if (await isArchivedArea(note.area_id))
    return { ok: false, reason: "archived_area" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("sort_inbox_item_to_note", {
    p_item_id: id,
    p_title: note.title,
    p_body: note.body ?? undefined,
    p_url: note.url ?? undefined,
    p_area_id: note.area_id ?? undefined,
  });
  return error ? sortRefusal(error) : { ok: true, id: data };
}

function sortRefusal(error: PostgrestError): SortResult {
  if (error.code === CONFLICT) return { ok: false, reason: "not_pending" };
  if (error.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  throw databaseFailure("inbox.sort", error);
}

// Whether a task or a note was born from an item.
export async function isFromInbox(
  type: "task" | "note",
  id: string,
): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select("id")
    .eq("result_type", type)
    .eq("result_id", id)
    .limit(1);
  if (error) throw databaseFailure("inbox.isFromInbox", error);
  return data.length > 0;
}

// The undo of the sorting, one call, one transaction (ADR-0011): the task is deleted and its item is
// to be sorted again, or nothing. False if it is completed, gone, or not born from an item.
export async function returnTaskToInbox(id: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("return_task_to_inbox", {
    p_task_id: id,
  });
  return isReturned(error);
}

// The same for a note. False if it is abandoned, gone, or not born from an item.
export async function returnNoteToInbox(id: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("return_note_to_inbox", {
    p_note_id: id,
  });
  return isReturned(error);
}

function isReturned(error: PostgrestError | null): boolean {
  if (error?.code === CONFLICT) return false;
  if (error) throw databaseFailure("inbox.return", error);
  return true;
}
