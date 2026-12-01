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

// Filters, as they are in the URL. "none" is the choice "without area" / "without priority"; an
// absent filter lets everything through, except that completed tasks are hidden by default.
export const NONE = "none";
export const ANY_STATUS = "all";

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
