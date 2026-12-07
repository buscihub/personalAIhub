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
  reasonSchema,
  titleSchema,
} from "@/lib/core/form-schema";
import {
  FILTER_PARAMS,
  NOTE_KINDS,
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

const kindSchema = z.enum(NOTE_KINDS, choiceError);

// The form of the Notes page also chooses the kind. newNoteSchema alone is also what the Inbox
// sends when it makes a note: there the kind is the default of the database (note). A new note is
// always active.
export const createNoteSchema = newNoteSchema.extend({ kind: kindSchema });

export const noteChangesSchema = createNoteSchema.extend({
  status: z.enum(NOTE_STATUSES, choiceError),
});

export type NewNote = z.infer<typeof newNoteSchema>;
export type CreatedNote = NewNote & { kind?: z.infer<typeof kindSchema> };
export type NoteChanges = z.infer<typeof noteChangesSchema>;

// "Abbandonata" on a note's page, with an optional reason (ADR-0015). Going back to "Attiva" needs
// only the id.
export const noteAbandonSchema = z.object({
  id: idSchema,
  reason: reasonSchema,
});

const filtersSchema = z.object({
  area: areaFilterSchema,
  kind: filter(kindSchema),
  status: filter(z.enum([...NOTE_STATUSES, ANY_STATUS])),
});

export function parseNoteFilters(
  searchParams: Record<string, string | string[] | undefined>,
): NoteFilters {
  return filtersSchema.parse({
    area: searchParams[FILTER_PARAMS.area],
    kind: searchParams[FILTER_PARAMS.kind],
    status: searchParams[FILTER_PARAMS.status],
  });
}
