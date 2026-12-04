import type { PostgrestError } from "@supabase/supabase-js";

// Postgres: the row points to one that does not exist.
export const FOREIGN_KEY_VIOLATION = "23503";
// Postgres: the row is already there.
export const UNIQUE_VIOLATION = "23505";

// What a repository throws when the database fails for a reason the user cannot fix. Only the
// operation and the code: the message and the details of Postgres can quote the row, and this
// text ends up in the server logs.
export function databaseFailure(
  operation: string,
  error: PostgrestError | null,
): Error {
  return new Error(`[db] ${operation} failed (${error?.code || "no answer"})`);
}
