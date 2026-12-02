import { isArchivedArea, type AreaRefusal } from "@/lib/core/areas";
import { ANY_STATUS, NONE } from "@/lib/core/filters";
import type { RomeDate } from "@/lib/core/time";
import { FOREIGN_KEY_VIOLATION, databaseFailure } from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import type { CreatedTask, TaskChanges } from "./schema";
import type { Task, TaskFilters } from "./values";

// Repository of the tasks: the only code that touches the `tasks` table (rules 2 and 8). No filter
// by user here: RLS gives each session its own rows and nothing without aal2 (§3.4). An expected
// refusal is a result; anything else throws.

const COLUMNS =
  "id, title, notes, status, priority, due_date, area_id, updated_at";

// Due date first (the ones without it last), then priority: the enum is declared high, medium,
// low, so ascending order is the right one. The last two make the order stable.
// dueBy: only the tasks with a due date, up to that day included. Not one of TaskFilters, which are
// what the URL of the task page can ask.
export async function listTasks(
  filters: TaskFilters & { dueBy?: RomeDate } = {},
): Promise<Task[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("tasks").select(COLUMNS);

  if (filters.status === undefined) query = query.neq("status", "done");
  else if (filters.status !== ANY_STATUS)
    query = query.eq("status", filters.status);

  if (filters.area === NONE) query = query.is("area_id", null);
  else if (filters.area) query = query.eq("area_id", filters.area);

  if (filters.priority === NONE) query = query.is("priority", null);
  else if (filters.priority) query = query.eq("priority", filters.priority);

  if (filters.dueBy) query = query.lte("due_date", filters.dueBy);

  const { data, error } = await query
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("priority", { ascending: true, nullsFirst: false })
    .order("created_at")
    .order("id");
  if (error) throw databaseFailure("tasks.list", error);
  return data;
}

export async function getTask(id: string): Promise<Task | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw databaseFailure("tasks.get", error);
  return data;
}

export type TaskWriteResult =
  { ok: true; task: Task } | { ok: false; reason: AreaRefusal | "not_found" };

// user_id is left to the database (default auth.uid()), as is the status when none is given (todo).
export async function createTask(
  task: CreatedTask,
): Promise<
  Extract<TaskWriteResult, { ok: true }> | { ok: false; reason: AreaRefusal }
> {
  if (await isArchivedArea(task.area_id))
    return { ok: false, reason: "archived_area" };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .insert(task)
    .select(COLUMNS)
    .single();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("tasks.create", error);
  return { ok: true, task: data };
}

// completed_at and updated_at follow from the triggers.
export async function updateTask(
  id: string,
  changes: TaskChanges,
): Promise<TaskWriteResult> {
  const archived = await isArchivedArea(changes.area_id);
  const supabase = await createSupabaseServerClient();
  let update = supabase.from("tasks").update(changes).eq("id", id);
  // An archived area can be kept, not chosen: only a task that already has it is written.
  if (archived) update = update.eq("area_id", changes.area_id!);
  const { data, error } = await update.select(COLUMNS).maybeSingle();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("tasks.update", error);
  if (data) return { ok: true, task: data };
  // Nothing written: because of the condition above, or because there is no such task.
  return {
    ok: false,
    reason: archived && (await getTask(id)) ? "archived_area" : "not_found",
  };
}

// Reopening gives "todo", and only to a task that is done: an old page must not take a task back
// from "in progress". A task that is gone, or already in that state, is left as it is.
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const update = supabase
    .from("tasks")
    .update({ status: done ? "done" : "todo" })
    .eq("id", id);
  const { error } = await (done
    ? update.neq("status", "done")
    : update.eq("status", "done"));
  if (error) throw databaseFailure("tasks.setDone", error);
}

// False if there was nothing to delete.
export async function deleteTask(id: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw databaseFailure("tasks.delete", error);
  return data.length > 0;
}

// How many tasks have this area, done ones included: the areas ask, before saying why one cannot
// be deleted (rule 8: they do not read this table themselves).
export async function countTasksInArea(areaId: string): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("area_id", areaId);
  if (error) throw databaseFailure("tasks.countInArea", error);
  return count ?? 0;
}
