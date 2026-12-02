import type { ANY_STATUS, NONE } from "@/lib/core/filters";
import { Constants, type Tables } from "@/lib/db/database.types";

// What a task is, for the server and for the browser (no zod, no database client here).

export type Task = Pick<
  Tables<"tasks">,
  | "id"
  | "title"
  | "notes"
  | "status"
  | "priority"
  | "due_date"
  | "area_id"
  | "updated_at"
>;
export type TaskStatus = Task["status"];
export type TaskPriority = NonNullable<Task["priority"]>;

// The values come from the generated types: the database decides them and their order.
export const TASK_STATUSES = Constants.public.Enums.task_status;
export const TASK_PRIORITIES = Constants.public.Enums.task_priority;

// What a new task can start as: a completed one would vanish from the list as it is saved.
export const NEW_TASK_STATUSES = [
  "todo",
  "in_progress",
] as const satisfies readonly TaskStatus[];

// Record: a value added to the enum without its label does not typecheck.
export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "Da fare",
  in_progress: "In corso",
  done: "Completato",
};
export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "Alta",
  medium: "Media",
  low: "Bassa",
};

// Completed tasks are hidden by default.
export type TaskFilters = {
  area?: string;
  priority?: TaskPriority | typeof NONE;
  status?: TaskStatus | typeof ANY_STATUS;
};

// Names of the query parameters (the URLs of the app are in Italian, like the paths).
export const FILTER_PARAMS = {
  area: "area",
  priority: "priorita",
  status: "stato",
} as const satisfies Record<keyof TaskFilters, string>;
