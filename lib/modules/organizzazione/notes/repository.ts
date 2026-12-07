import { isArchivedArea, type AreaRefusal } from "@/lib/core/areas";
import { ANY_STATUS, NONE } from "@/lib/core/filters";
import { FOREIGN_KEY_VIOLATION, databaseFailure } from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import type { CreatedNote, NoteChanges } from "./schema";
import type { Note, NoteFilters, NoteSummary } from "./values";

// Repository of the notes: the only code that touches the `notes` table (rules 2 and 8). No filter
// by user here: RLS gives each session its own rows and nothing without aal2 (§3.4). An expected
// refusal is a result; anything else throws.

const COLUMNS =
  "id, title, body, url, kind, status, area_id, abandon_reason, updated_at";

// Last change first; the id makes the order stable.
export async function listNotes(
  filters: NoteFilters = {},
): Promise<NoteSummary[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("notes").select("id, title, kind, status, area_id");

  // Without a status, the active notes only: the abandoned ones are found with the filter.
  if (filters.status === undefined) query = query.eq("status", "active");
  else if (filters.status !== ANY_STATUS)
    query = query.eq("status", filters.status);

  if (filters.kind) query = query.eq("kind", filters.kind);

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
  | { ok: false; reason: AreaRefusal | "not_found" | "not_allowed" };

// user_id is left to the database (default auth.uid()), as are the status (active) and the kind
// when none is given (note).
export async function createNote(
  note: CreatedNote,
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
  // "Abandoned" can be kept, not chosen: a note enters it only from setNoteStatus, which asks the
  // reason. The condition is in the update itself: an old page cannot slip in between. Kept, the
  // note keeps its reason too (changes has no abandon_reason).
  if (changes.status === "abandoned") update = update.eq("status", "abandoned");
  const { data, error } = await update.select(COLUMNS).maybeSingle();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("notes.update", error);
  if (data) return { ok: true, note: data };
  // Nothing written: because of the conditions above, or because there is no such note.
  const current = await getNote(id);
  if (!current) return { ok: false, reason: "not_found" };
  if (changes.status === "abandoned" && current.status !== "abandoned")
    return { ok: false, reason: "not_allowed" };
  return { ok: false, reason: archived ? "archived_area" : "not_found" };
}

// The reason goes only with "abandoned": the type does not let it go with "active".
export type NoteStatusTarget =
  { status: "active" } | { status: "abandoned"; reason: string | null };

export type NoteStatusChange =
  { ok: true } | { ok: false; reason: "not_found" | "not_allowed" };

// From each status only to the other one, and only if the note is still in the status it was
// seen in: an old page must not abandon again (with another reason) a note abandoned meanwhile,
// nor change one that is already active. Both conditions are in the update itself. Going back to
// "active", the database clears the reason (trigger). Valid for every kind of note.
export async function setNoteStatus(
  id: string,
  target: NoteStatusTarget,
): Promise<NoteStatusChange> {
  const supabase = await createSupabaseServerClient();
  const update =
    target.status === "abandoned"
      ? supabase
          .from("notes")
          .update({ status: "abandoned", abandon_reason: target.reason })
          .eq("status", "active")
      : supabase
          .from("notes")
          .update({ status: "active" })
          .eq("status", "abandoned");
  const { data, error } = await update.eq("id", id).select("id").maybeSingle();
  if (error) throw databaseFailure("notes.setStatus", error);
  if (data) return { ok: true };
  // Nothing written: because of the status it started from, or because there is no such note.
  return {
    ok: false,
    reason: (await getNote(id)) ? "not_allowed" : "not_found",
  };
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

// How many notes have this area, abandoned ones included: the areas ask, before saying why one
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
