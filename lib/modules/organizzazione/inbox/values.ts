import type { Tables } from "@/lib/db/database.types";

// What an Inbox item is, for the server and for the browser (no zod, no database client here).

export type InboxItem = Pick<
  Tables<"inbox_items">,
  "id" | "text" | "updated_at"
>;

// The text as it is stored. Browsers send the line breaks of a textarea as CRLF; Postgres refuses
// the NUL character, and the capture must not fail for that. The same function for the server and
// for the draft, which is compared with what is stored.
export function storedText(text: string): string {
  return text.replaceAll("\r\n", "\n").replaceAll("\0", "").trim();
}

// The title proposed for the task or the note: the whole text, on the one line of a title field.
export function proposedTitle(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
