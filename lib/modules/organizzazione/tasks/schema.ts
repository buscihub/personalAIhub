import { z } from "zod";
import {
  ANY_STATUS,
  FILTER_PARAMS,
  NONE,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskFilters,
} from "./values";

// What comes from outside (forms, URL) becomes a typed value here or is refused. The database has
// the same rules (not-blank title, enums, foreign key): this gives the readable message.

// z.guid(), not z.uuid(): any id Postgres accepts, whatever its version bits.
export const taskIdSchema = z.guid();

// A form sends "" for an empty field; the database wants null.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable());

const choice = { error: "Scelta non valida." };

// The fields are all required to be there, even if empty: a request without one of them must not
// erase what the task already has.
export const newTaskSchema = z.object({
  title: z
    .string({ error: "Scrivi un titolo." })
    .trim()
    .min(1, { error: "Scrivi un titolo." }),
  notes: z
    .string({ error: "Testo non valido." })
    // Browsers send the line breaks of a textarea as CRLF.
    .transform((text) => text.replaceAll("\r\n", "\n"))
    .transform((text) => (text.trim() === "" ? null : text)),
  priority: optional(z.enum(TASK_PRIORITIES, choice)),
  // A calendar day that exists (no 30 February). Year 0 is a valid ISO date but not for Postgres.
  due_date: optional(
    z.iso
      .date({ error: "Data non valida." })
      .refine((day) => !day.startsWith("0000"), { error: "Data non valida." }),
  ),
  area_id: optional(z.guid(choice)),
});

export const taskChangesSchema = newTaskSchema.extend({
  status: z.enum(TASK_STATUSES, choice),
});

export type NewTask = z.infer<typeof newTaskSchema>;
export type TaskChanges = z.infer<typeof taskChangesSchema>;

// The check of a list row: the state to set, not "toggle".
export const taskCheckSchema = z.object({
  id: taskIdSchema,
  done: z.enum(["true", "false"]).transform((value) => value === "true"),
});

export type TaskField = keyof TaskChanges;
export type TaskFieldErrors = Partial<Record<TaskField, string>>;

// First message of each field, for the form.
export function taskFieldErrors(
  error: z.ZodError<NewTask> | z.ZodError<TaskChanges>,
): TaskFieldErrors {
  const { fieldErrors } = z.flattenError(error as z.ZodError<TaskChanges>);
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([field, messages]) => [
      field,
      messages?.[0],
    ]),
  );
}

// A filter that makes no sense (an old link, a hand-written URL, a repeated parameter) is ignored.
const filtersSchema = z.object({
  area: z
    .union([z.literal(NONE), z.guid()])
    .optional()
    .catch(undefined),
  priority: z
    .enum([...TASK_PRIORITIES, NONE])
    .optional()
    .catch(undefined),
  status: z
    .enum([...TASK_STATUSES, ANY_STATUS])
    .optional()
    .catch(undefined),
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
