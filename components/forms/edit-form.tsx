"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { FieldErrors } from "@/lib/core/form-schema";
import { FormMessage } from "./form-message";
import type { FormState } from "./form-state";
import { useFormAction } from "./use-form-action";

// The form of something that exists: its title, then the other fields (`children`).
export function EditForm<Values extends { title: string }>({
  label,
  item,
  action,
  children,
}: {
  label: string;
  item: { id: string; title: string; updated_at: string };
  action: (formData: FormData) => Promise<FormState<Values>>;
  children: (errors: FieldErrors<Values> | undefined) => ReactNode;
}) {
  const { state, pending, formProps } = useFormAction(action);
  const { fieldErrors, saved } = (state ?? {}) as FormState<Values>;

  return (
    <form {...formProps} aria-label={label} className="flex flex-col gap-4">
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
        <Field
          label="Titolo"
          name="title"
          required
          autoComplete="off"
          defaultValue={item.title}
          error={fieldErrors?.title}
        />
        {children(fieldErrors)}
      </fieldset>
      <FormMessage message={state?.error} tone="error" />
      <FormMessage message={saved && "Salvato."} tone="info" />
      <Button type="submit" disabled={pending}>
        {pending ? "Salvo…" : "Salva"}
      </Button>
    </form>
  );
}
