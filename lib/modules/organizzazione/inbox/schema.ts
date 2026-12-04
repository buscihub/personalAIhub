import { z } from "zod";
import { idSchema } from "@/lib/core/form-schema";
import { storedText } from "./values";

// What comes from outside (forms) becomes a typed value here or is refused.

const textSchema = z
  .string({ error: "Scrivi qualcosa." })
  .transform(storedText)
  .pipe(z.string().min(1, { error: "Scrivi qualcosa." }));

// The id is chosen by the browser. One that makes no sense must not stop a capture: the text is
// what matters, the item just gets an id of its own.
export const captureSchema = z.object({
  id: idSchema.catch(() => crypto.randomUUID()),
  text: textSchema,
});

export const itemTextSchema = z.object({ text: textSchema });

export type Capture = z.infer<typeof captureSchema>;
export type ItemText = z.infer<typeof itemTextSchema>;
