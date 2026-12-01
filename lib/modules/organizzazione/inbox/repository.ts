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

// Saves a text under the id chosen by the browser. The same call may arrive twice (the first answer
// got lost, so it was sent again, maybe after correcting the text), and the item may have moved on
// meanwhile. When this returns, the text is in the database: at worst twice, never zero times.
export async function captureItem({ id, text }: Capture): Promise<void> {
  if (await insertItem({ id, text })) return;

  // The id is taken. Still to be sorted: it is the same item, with the last text.
  if (await updateItemText(id, text)) return;

  // Sorted or discarded already. With this same text, it had been saved...
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("inbox_items")
    .select("text")
    .eq("id", id)
    .maybeSingle();
  if (error) throw databaseFailure("inbox.capture", error);
  if (data?.text === text) return;

  // ...with another one, what was sorted stays as history and this is a new item. The same if the
  // row cannot be seen (deleted a moment ago, or an id of someone else).
  await insertItem({ text });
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

// The error of the sorting functions (migration inbox_items).
const NOT_PENDING = "PT409";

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
  if (error.code === NOT_PENDING) return { ok: false, reason: "not_pending" };
  if (error.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  throw databaseFailure("inbox.sort", error);
}
