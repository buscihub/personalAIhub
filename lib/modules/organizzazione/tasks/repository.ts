import { isArchivedArea, type AreaRefusal } from "@/lib/core/areas";
import { ANY_STATUS, NONE } from "@/lib/core/filters";
import type { RomeDate } from "@/lib/core/time";
import { FOREIGN_KEY_VIOLATION, databaseFailure } from "@/lib/db/errors";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import type { CreatedTask, TaskChanges } from "./schema";
import { OPEN_TASK_STATUSES, type Task, type TaskFilters } from "./values";

// Repository of the tasks: the only code that touches the `tasks` table (rules 2 and 8). No filter
// by user here: RLS gives each session its own rows and nothing without aal2 (§3.4). An expected
// refusal is a result; anything else throws.

const COLUMNS =
  "id, title, notes, status, priority, due_date, area_id, skip_reason, updated_at";

// Due date first (the ones without it last), then priority: the enum is declared high, medium,
// low, so ascending order is the right one. The last two make the order stable.
// dueBy: only the tasks with a due date, up to that day included. Not one of TaskFilters, which are
// what the URL of the task page can ask.
export async function listTasks(
  filters: TaskFilters & { dueBy?: RomeDate } = {},
): Promise<Task[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("tasks").select(COLUMNS);

  // Without a status, the open tasks only: done and skipped ones are found with the filter.
  if (filters.status === undefined)
    query = query.in("status", OPEN_TASK_STATUSES);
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
  | { ok: true; task: Task }
  | { ok: false; reason: AreaRefusal | "not_found" | "not_allowed" };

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
  // Skipped and done exclude each other (ADR-0015). "Skipped" can be kept, not chosen: a task
  // enters it only from skipTask, which asks the reason. "Done" can be chosen, or kept, but not by
  // a skipped task. Both conditions are in the update itself: an old page cannot slip in between.
  if (changes.status === "skipped") update = update.eq("status", "skipped");
  if (changes.status === "done") update = update.neq("status", "skipped");
  const { data, error } = await update.select(COLUMNS).maybeSingle();
  if (error?.code === FOREIGN_KEY_VIOLATION)
    return { ok: false, reason: "unknown_area" };
  if (error) throw databaseFailure("tasks.update", error);
  if (data) return { ok: true, task: data };
  // Nothing written: because of the conditions above, or because there is no such task.
  const current = await getTask(id);
  if (!current) return { ok: false, reason: "not_found" };
  if (!statusAllowed(current.status, changes.status))
    return { ok: false, reason: "not_allowed" };
  return { ok: false, reason: archived ? "archived_area" : "not_found" };
}

// The same rule as the conditions of updateTask, to say why nothing was written.
function statusAllowed(from: Task["status"], to: Task["status"]): boolean {
  if (to === "skipped") return from === "skipped";
  if (to === "done") return from !== "skipped";
  return true;
}

// Completing is only for an open task: a skipped one is closed, and it is not completed (ADR-0015);
// one already done keeps its completion date. Reopening gives "todo", and only to a task that is
// done: an old page must not take a task back from "in progress". Anything else is left as it is.
export async function setTaskDone(
  id: string,
  done: boolean,
): Promise<TaskStatusChange> {
  const supabase = await createSupabaseServerClient();
  const update = supabase
    .from("tasks")
    .update({ status: done ? "done" : "todo" })
    .eq("id", id);
  const { data, error } = await (
    done ? update.in("status", OPEN_TASK_STATUSES) : update.eq("status", "done")
  )
    .select("id")
    .maybeSingle();
  if (error) throw databaseFailure("tasks.setDone", error);
  return statusChange(id, data !== null);
}

export type TaskStatusChange =
  { ok: true } | { ok: false; reason: "not_found" | "not_allowed" };

// Skipping is only for an open task, and only from here (updateTask keeps "skipped", never sets it):
// an old page must not turn a task that was completed (or skipped) meanwhile into a skipped one.
// Skipped is closed, and never completed directly (ADR-0015): it is reopened with "Riprendi"
// (resumeTask), or from the edit form to "todo" or "in progress"; only then it can be completed.
// Whichever way it leaves "skipped", the database clears the reason; completed_at stays null.
export async function skipTask(
  id: string,
  reason: string | null,
): Promise<TaskStatusChange> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status: "skipped", skip_reason: reason })
    .eq("id", id)
    .in("status", OPEN_TASK_STATUSES)
    .select("id")
    .maybeSingle();
  if (error) throw databaseFailure("tasks.skip", error);
  return statusChange(id, data !== null);
}

// Resuming gives "todo", like reopening, and only to a skipped task: an old page must not take a
// task back from "in progress" or "done". The trigger clears the reason.
export async function resumeTask(id: string): Promise<TaskStatusChange> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status: "todo" })
    .eq("id", id)
    .eq("status", "skipped")
    .select("id")
    .maybeSingle();
  if (error) throw databaseFailure("tasks.resume", error);
  return statusChange(id, data !== null);
}

// Nothing written: because of the status it started from, or because there is no such task.
async function statusChange(
  id: string,
  written: boolean,
): Promise<TaskStatusChange> {
  if (written) return { ok: true };
  return {
    ok: false,
    reason: (await getTask(id)) ? "not_allowed" : "not_found",
  };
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
