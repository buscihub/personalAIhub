import type { FieldErrors } from "@/lib/core/form-schema";

// What the action behind a create or edit form answers.
export type FormState<Values> = {
  error?: string | null;
  fieldErrors?: FieldErrors<Values>;
  saved?: { id: string; title: string };
};
