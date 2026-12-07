"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { FieldErrors } from "@/lib/core/form-schema";
import { FormMessage } from "./form-message";
import type { FormState } from "./form-state";
import { summaryClass } from "./styles";
import { useFormAction } from "./use-form-action";

// The form above a list. A title is enough; the rest (`children`) is one tap away.
export function CreateForm<Values extends { title: string }>({
  label,
  detailsLabel,
  savedLabel,
  listPath,
  action,
  children,
}: {
  label: string;
  detailsLabel: string;
  savedLabel: string;
  listPath: string;
  action: (formData: FormData) => Promise<FormState<Values>>;
  children: (errors: FieldErrors<Values> | undefined) => ReactNode;
}) {
  const { state, pending, formProps } = useFormAction(
    action,
    (result, form, sent) => {
      // Empty for the next one, unless something has been written meanwhile.
      if (!form || !("saved" in result) || !result.saved) return;
      if (sameFields(new FormData(form), sent)) form.reset();
    },
  );
  const { fieldErrors, saved } = (state ?? {}) as FormState<Values>;
  const hasDetailErrors = Object.keys(fieldErrors ?? {}).some(
    (field) => field !== "title",
  );

  return (
    <form
      {...formProps}
      aria-label={label}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Field
            label={label}
            name="title"
            required
            autoComplete="off"
            error={fieldErrors?.title}
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Aggiungo…" : "Aggiungi"}
        </Button>
      </div>
      {/* An error on one of these fields must not stay behind a closed line. */}
      <details open={hasDetailErrors || undefined}>
        <summary className={summaryClass}>{detailsLabel}</summary>
        <div className="flex flex-col gap-4 pt-2">{children(fieldErrors)}</div>
      </details>
      <FormMessage message={state?.error} tone="error" />
      {saved && (
        // Said here too, not only by the list: a filter may hide what was added.
        <p role="status" className="text-sm wrap-break-word text-muted">
          {savedLabel}:{" "}
          <Link
            href={`${listPath}/${saved.id}`}
            className="font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {saved.title}
          </Link>
        </p>
      )}
    </form>
  );
}

// Text fields only: no file is ever sent by these forms.
function sameFields(a: FormData, b: FormData): boolean {
  return JSON.stringify([...a]) === JSON.stringify([...b]);
}
