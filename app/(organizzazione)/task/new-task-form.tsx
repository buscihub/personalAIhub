"use client";

import Link from "next/link";
import { FormMessage } from "@/components/forms/form-message";
import { summaryClass } from "@/components/forms/styles";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { TASKS_PATH } from "@/lib/core/routes";
import { createTaskAction, type TaskFormState } from "./actions";
import { TaskDetailFields } from "./task-fields";

// A title is enough; the rest is one tap away. `areaId` is the area of the active filter: a task
// added while looking at "Studio" belongs there, and shows up in the list.
export function NewTaskForm({
  areas,
  areaId,
}: {
  areas: Area[];
  areaId: string | null;
}) {
  const { state, pending, formProps } = useFormAction<TaskFormState>(
    createTaskAction,
    (result, form, sent) => {
      // Empty for the next one, unless the next title is already being written.
      const title = form?.elements.namedItem("title");
      const untouched =
        title instanceof HTMLInputElement && title.value === sent.get("title");
      if ("saved" in result && result.saved && untouched) form?.reset();
    },
  );
  const { fieldErrors, saved } = (state ?? {}) as TaskFormState;

  return (
    <form
      {...formProps}
      aria-label="Nuovo task"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <Field
            label="Nuovo task"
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
      <details open={fieldErrors && !fieldErrors.title ? true : undefined}>
        <summary className={summaryClass}>
          Area, priorità, scadenza, note
        </summary>
        <div className="flex flex-col gap-4 pt-2">
          <TaskDetailFields
            areas={areas}
            defaults={{ area_id: areaId }}
            errors={fieldErrors}
          />
        </div>
      </details>
      <FormMessage message={state?.error} tone="error" />
      {saved && (
        // Said here too, not only by the list: a filter may hide the new task.
        <p role="status" className="text-sm wrap-break-word text-muted">
          Aggiunto:{" "}
          <Link
            href={`${TASKS_PATH}/${saved.id}`}
            className="font-medium text-accent underline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {saved.title}
          </Link>
        </p>
      )}
    </form>
  );
}
