import { z } from "zod";
import { ANY_STATUS } from "@/lib/core/filters";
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
  NEW_NOTE_STATUSES,
  NOTE_STATUSES,
  type NoteFilters,
} from "./values";

// What comes from outside (forms, URL) becomes a typed value here or is refused. The database has
// the same rules: this gives the readable message.

const linkError = {
  error: "Scrivi un link completo, che inizi con http:// o https://.",
};

// The regular expression is the one of the database (notes_url_http): no javascript:, no data:.
// canParse() also refuses what only looks like an address ("https://").
const urlSchema = optional(
  z
    .string(linkError)
    .regex(/^https?:\/\/\S+$/i, linkError)
    .refine((url) => URL.canParse(url), linkError),
);

// The fields are all required to be there, even if empty: a request without one of them must not
// erase what the note already has.
export const newNoteSchema = z.object({
  title: titleSchema,
  body: longTextSchema,
  // Spaces around a pasted link are not part of it.
  url: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    urlSchema,
  ),
  area_id: areaIdSchema,
});

export const noteChangesSchema = newNoteSchema.extend({
  status: z.enum(NOTE_STATUSES, choiceError),
});

// The form of the Notes page also chooses how the note starts. newNoteSchema alone is also what
// the Inbox sends when it makes a note: there the status is the default (idea).
export const createNoteSchema = newNoteSchema.extend({
  status: z.enum(NEW_NOTE_STATUSES, choiceError),
});

export type NewNote = z.infer<typeof newNoteSchema>;
export type CreatedNote = NewNote & {
  status?: (typeof NEW_NOTE_STATUSES)[number];
};
export type NoteChanges = z.infer<typeof noteChangesSchema>;

// The status buttons of a note's page: the status to set, not "next".
export const noteStatusSchema = z.object({
  id: idSchema,
  status: z.enum(NOTE_STATUSES, choiceError),
});

const filtersSchema = z.object({
  area: areaFilterSchema,
  status: filter(z.enum([...NOTE_STATUSES, ANY_STATUS])),
});

export function parseNoteFilters(
  searchParams: Record<string, string | string[] | undefined>,
): NoteFilters {
  return filtersSchema.parse({
    area: searchParams[FILTER_PARAMS.area],
    status: searchParams[FILTER_PARAMS.status],
  });
}
