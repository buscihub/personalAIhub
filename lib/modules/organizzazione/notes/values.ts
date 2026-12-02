import type { ANY_STATUS } from "@/lib/core/filters";
import { Constants, type Tables } from "@/lib/db/database.types";

// What a note is, for the server and for the browser (no zod, no database client here).

export type Note = Pick<
  Tables<"notes">,
  "id" | "title" | "body" | "url" | "status" | "area_id" | "updated_at"
>;
// A row of the list: the text of the notes stays in the database.
export type NoteSummary = Pick<Note, "id" | "title" | "status" | "area_id">;
export type NoteStatus = Note["status"];

// The values come from the generated types: the database decides them and their order.
export const NOTE_STATUSES = Constants.public.Enums.note_status;

// What a new note can start as: an archived one would vanish from the list as it is saved.
export const NEW_NOTE_STATUSES = [
  "idea",
  "in_progress",
] as const satisfies readonly NoteStatus[];

// Record: a value added to the enum without its label does not typecheck.
export const STATUS_LABELS: Record<NoteStatus, string> = {
  idea: "Idea",
  in_progress: "In corso",
  archived: "Archiviata",
};

// Archived notes are hidden by default.
export type NoteFilters = {
  area?: string;
  status?: NoteStatus | typeof ANY_STATUS;
};

// Names of the query parameters, the same as for the tasks.
export const FILTER_PARAMS = {
  area: "area",
  status: "stato",
} as const satisfies Record<keyof NoteFilters, string>;
