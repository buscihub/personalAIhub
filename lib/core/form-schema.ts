import { z } from "zod";
import { NONE } from "./filters";

// The rules the forms and the URLs of every module have in common.

// z.guid(), not z.uuid(): any id Postgres accepts, whatever its version bits.
export const idSchema = z.guid();

export const choiceError = { error: "Scelta non valida." };

// A form sends "" for an empty field; the database wants null.
export const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? null : value), schema.nullable());

export const titleSchema = z
  .string({ error: "Scrivi un titolo." })
  .trim()
  .min(1, { error: "Scrivi un titolo." });

// A textarea that may be empty. The field has to be there, even if empty: a request without it
// must not erase what is saved.
export const longTextSchema = z
  .string({ error: "Testo non valido." })
  // Browsers send the line breaks of a textarea as CRLF.
  .transform((text) => text.replaceAll("\r\n", "\n"))
  .transform((text) => (text.trim() === "" ? null : text));

// Why something was closed (a skipped task, an abandoned note): optional. Trimmed, and nothing but
// white space is no reason (null), as the database wants: its checks refuse a blank reason. No
// length limit, like the other long texts. A request without the field closes without a reason:
// unlike an edit, there is nothing to erase.
export const reasonSchema = z
  .string({ error: "Testo non valido." })
  .optional()
  // Browsers send the line breaks of a textarea as CRLF.
  .transform((text) => text?.replaceAll("\r\n", "\n").trim() || null);

export const areaIdSchema = optional(z.guid(choiceError));

// A filter that makes no sense (an old link, a hand-written URL, a repeated parameter) is ignored.
export const filter = <T extends z.ZodType>(schema: T) =>
  schema.optional().catch(undefined);

export const areaFilterSchema = filter(z.union([z.literal(NONE), z.guid()]));

export type FieldErrors<Values> = Partial<Record<keyof Values, string>>;

// First message of each field, for the form.
export function fieldErrors<Values>(
  error: z.ZodError<Values>,
): FieldErrors<Values> {
  return Object.fromEntries(
    Object.entries<string[] | undefined>(z.flattenError(error).fieldErrors).map(
      ([field, messages]) => [field, messages?.[0]],
    ),
  ) as FieldErrors<Values>;
}
