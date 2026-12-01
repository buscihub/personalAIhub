import { ANY_STATUS, NONE } from "@/lib/core/filters";
import { FOREIGN_KEY_VIOLATION, databaseFailure } from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import type { NewNote, NoteChanges } from "./schema";
import type { Note, NoteFilters, NoteSummary } from "./values";

// Repository of the notes: the only code that touches the `notes` table (rules 2 and 8). No filter
// by user here: RLS gives each session its own rows and nothing without aal2 (§3.4). An expected
// refusal is a result; anything else throws.

const COLUMNS = "id, title, body, url, status, area_id, updated_at";

// Last change first; the id makes the order stable.
export async function listNotes(
  filters: NoteFilters = {},
): Promise<NoteSummary[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("notes").select("id, title, status, area_id");

  if (filters.status === undefined) query = query.neq("status", "archived");
  else if (filters.status !== ANY_STATUS)
    query = query.eq("status", filters.status);

  if (filters.area === NONE) query = query.is("area_id", null);
  else if (filters.area) query = query.eq("area_id", filters.area);

  const { data, error } = await query
    .order("updated_at", { ascending: false })
    .order("id");
  if (error) throw databaseFailure("notes.list", error);
  return data;
}

export async function getNote(id: string): Promise<Note | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("notes")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw databaseFailure("notes.get", error);
  return data;
}

export type NoteWriteResult =
  | { ok: true; note: Note }
  // unknown_area: it does not exist, or it belongs to someone else (the composite foreign key).
  | { ok: false; reason: "unknown_area" | "not_found" };

// user_id is left to the database (default auth.uid()), as is the status of a new note (idea).
export async function createNote(note: NewNote): Promise<NoteWriteResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("notes")
    .insert(note)
    .select(COLUMNS)
    .single();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("notes.create", error);
  return { ok: true, note: data };
}

export async function updateNote(
  id: string,
  changes: NoteChanges,
): Promise<NoteWriteResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("notes")
    .update(changes)
    .eq("id", id)
    .select(COLUMNS)
    .maybeSingle();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("notes.update", error);
  return data ? { ok: true, note: data } : { ok: false, reason: "not_found" };
}

// A note that is gone, or already archived, is left as it is. The way back is the status in the
// form: only the user knows whether it was an idea or in progress.
export async function archiveNote(id: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("notes")
    .update({ status: "archived" })
    .eq("id", id)
    .neq("status", "archived");
  if (error) throw databaseFailure("notes.archive", error);
}

// False if there was nothing to delete.
export async function deleteNote(id: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("notes")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw databaseFailure("notes.delete", error);
  return data.length > 0;
}
