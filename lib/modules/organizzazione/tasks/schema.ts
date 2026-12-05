import { z } from "zod";
import { ANY_STATUS, NONE } from "@/lib/core/filters";
import {
  areaFilterSchema,
  areaIdSchema,
  choiceError,
  filter,
  idSchema,
  longTextSchema,
  optional,
  titleSchema,
} from "@/lib/core/form-schema";
import {
  FILTER_PARAMS,
  NEW_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskFilters,
} from "./values";

// What comes from outside (forms, URL) becomes a typed value here or is refused. The database has
// the same rules (not-blank title, enums, foreign key): this gives the readable message.

// The fields are all required to be there, even if empty: a request without one of them must not
// erase what the task already has.
export const newTaskSchema = z.object({
  title: titleSchema,
  notes: longTextSchema,
  priority: optional(z.enum(TASK_PRIORITIES, choiceError)),
  // A calendar day that exists (no 30 February). Year 0 is a valid ISO date but not for Postgres.
  due_date: optional(
    z.iso
      .date({ error: "Data non valida." })
      .refine((day) => !day.startsWith("0000"), { error: "Data non valida." }),
  ),
  area_id: areaIdSchema,
});

export const taskChangesSchema = newTaskSchema.extend({
  status: z.enum(TASK_STATUSES, choiceError),
});

// The form of the Tasks page also chooses how the task starts. newTaskSchema alone is also what
// the Inbox sends when it makes a task: there the status is the default (todo).
export const createTaskSchema = newTaskSchema.extend({
  status: z.enum(NEW_TASK_STATUSES, choiceError),
});

export type NewTask = z.infer<typeof newTaskSchema>;
export type CreatedTask = NewTask & {
  status?: (typeof NEW_TASK_STATUSES)[number];
};
export type TaskChanges = z.infer<typeof taskChangesSchema>;

// The check of a list row: the state to set, not "toggle".
export const taskCheckSchema = z.object({
  id: idSchema,
  done: z.enum(["true", "false"]).transform((value) => value === "true"),
});

// Why a task is skipped: optional. Trimmed, and nothing but white space is no reason (null), as the
// database wants: its check refuses a blank reason. No length limit, like the other long texts.
// A request without the field skips without a reason: unlike an edit, there is nothing to erase.
export const skipReasonSchema = z
  .string({ error: "Testo non valido." })
  .optional()
  // Browsers send the line breaks of a textarea as CRLF.
  .transform((text) => text?.replaceAll("\r\n", "\n").trim() || null);

export const taskSkipSchema = z.object({
  id: idSchema,
  reason: skipReasonSchema,
});

const filtersSchema = z.object({
  area: areaFilterSchema,
  priority: filter(z.enum([...TASK_PRIORITIES, NONE])),
  status: filter(z.enum([...TASK_STATUSES, ANY_STATUS])),
});

export function parseTaskFilters(
  searchParams: Record<string, string | string[] | undefined>,
): TaskFilters {
  return filtersSchema.parse({
    area: searchParams[FILTER_PARAMS.area],
    priority: searchParams[FILTER_PARAMS.priority],
    status: searchParams[FILTER_PARAMS.status],
  });
}
