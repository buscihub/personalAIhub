import { z } from "zod";
import { ANY_STATUS } from "@/lib/core/filters";
import {
  areaFilterSchema,
  areaIdSchema,
  choiceError,
  filter,
  longTextSchema,
  optional,
  titleSchema,
} from "@/lib/core/form-schema";
import { FILTER_PARAMS, NOTE_STATUSES, type NoteFilters } from "./values";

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

export type NewNote = z.infer<typeof newNoteSchema>;
export type NoteChanges = z.infer<typeof noteChangesSchema>;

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
