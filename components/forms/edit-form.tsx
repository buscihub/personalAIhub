"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { FieldErrors } from "@/lib/core/form-schema";
import { FormMessage } from "./form-message";
import type { FormState } from "./form-state";
import { useFormAction } from "./use-form-action";

// The form of something that exists, with its fields (`children`).
// `after`: what the answer of the action asks for, outside of the form.
export function EditForm<Values, Extra extends object = object>({
  label,
  item,
  submitLabel = "Salva",
  pendingLabel = "Salvo…",
  action,
  after,
  children,
}: {
  label: string;
  item: { id: string; updated_at: string };
  submitLabel?: string;
  pendingLabel?: string;
  action: (formData: FormData) => Promise<FormState<Values> & Extra>;
  after?: (
    state: (FormState<Values> & Extra) | { error: string } | null,
    setState: (state: FormState<Values> & Extra) => void,
  ) => ReactNode;
  children: (errors: FieldErrors<Values> | undefined) => ReactNode;
}) {
  const { state, pending, formProps, setState } = useFormAction(action);
  const { fieldErrors, saved } = (state ?? {}) as FormState<Values>;

  return (
    <>
      {/* autoComplete: see Textarea in Field. Safari looks at the form, not at the single field. */}
      <form
        {...formProps}
        aria-label={label}
        autoComplete="off"
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="id" value={item.id} />
        {/* The key: when the item changes (here, or from a list while this page was hidden) the
          fields start again from what is saved. Without it an old "Da fare" left in this form
          would reopen a task completed elsewhere. Disabled while saving, because that restart
          would drop what is typed meanwhile. */}
        <fieldset
          key={item.updated_at}
          disabled={pending}
          className="flex min-w-0 flex-col gap-4"
        >
          {children(fieldErrors)}
        </fieldset>
        <FormMessage message={state?.error} tone="error" />
        <FormMessage message={saved && "Salvato."} tone="info" />
        <Button type="submit" disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </Button>
      </form>
      {after?.(state, setState)}
    </>
  );
}

export function TitleField({
  title,
  error,
}: {
  title: string;
  error: string | undefined;
}) {
  return (
    <Field
      label="Titolo"
      name="title"
      required
      autoComplete="off"
      defaultValue={title}
      error={error}
    />
  );
}
