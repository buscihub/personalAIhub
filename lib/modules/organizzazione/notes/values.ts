import type { ANY_STATUS } from "@/lib/core/filters";
import { Constants, type Tables } from "@/lib/db/database.types";

// What a note is, for the server and for the browser (no zod, no database client here).

export type Note = Pick<
  Tables<"notes">,
  | "id"
  | "title"
  | "body"
  | "url"
  | "kind"
  | "status"
  | "area_id"
  | "abandon_reason"
  | "updated_at"
>;
// A row of the list: the text of the notes stays in the database.
export type NoteSummary = Pick<
  Note,
  "id" | "title" | "kind" | "status" | "area_id"
>;
export type NoteStatus = Note["status"];
export type NoteKind = Note["kind"];

// The values come from the generated types: the database decides them and their order.
export const NOTE_STATUSES = Constants.public.Enums.note_status;
export const NOTE_KINDS = Constants.public.Enums.note_kind;

// What a note is (ADR-0014). The default of the database, for a note from the Inbox, is "note".
export const KIND_LABELS: Record<NoteKind, string> = {
  idea: "Idea",
  resource: "Risorsa",
  note: "Appunto",
};

// Record: a value added to the enum without its label does not typecheck. A note is active or
// abandoned (ADR-0016): there is no archive, a note that is no longer needed is deleted.
export const STATUS_LABELS: Record<NoteStatus, string> = {
  active: "Attiva",
  abandoned: "Abbandonata",
};

// Without a status, only the active notes.
export type NoteFilters = {
  area?: string;
  kind?: NoteKind;
  status?: NoteStatus | typeof ANY_STATUS;
};

// Names of the query parameters, the same as for the tasks.
export const FILTER_PARAMS = {
  area: "area",
  kind: "tipo",
  status: "stato",
} as const satisfies Record<keyof NoteFilters, string>;
