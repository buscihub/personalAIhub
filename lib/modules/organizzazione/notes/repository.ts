import { isArchivedArea, type AreaRefusal } from "@/lib/core/areas";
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
  { ok: true; note: Note } | { ok: false; reason: AreaRefusal | "not_found" };

// user_id is left to the database (default auth.uid()), as is the status of a new note (idea).
export async function createNote(
  note: NewNote,
): Promise<
  Extract<NoteWriteResult, { ok: true }> | { ok: false; reason: AreaRefusal }
> {
  if (await isArchivedArea(note.area_id))
    return { ok: false, reason: "archived_area" };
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
  const archived = await isArchivedArea(changes.area_id);
  const supabase = await createSupabaseServerClient();
  let update = supabase.from("notes").update(changes).eq("id", id);
  // An archived area can be kept, not chosen: only a note that already has it is written.
  if (archived) update = update.eq("area_id", changes.area_id!);
  const { data, error } = await update.select(COLUMNS).maybeSingle();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("notes.update", error);
  if (data) return { ok: true, note: data };
  // Nothing written: because of the condition above, or because there is no such note.
  return {
    ok: false,
    reason: archived && (await getNote(id)) ? "archived_area" : "not_found",
  };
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

// How many notes have this area, archived ones included: the areas ask, before saying why one
// cannot be deleted (rule 8: they do not read this table themselves).
export async function countNotesInArea(areaId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("notes")
    .select("id", { count: "exact", head: true })
    .eq("area_id", areaId);
  if (error) throw databaseFailure("notes.countInArea", error);
  return count ?? 0;
}
