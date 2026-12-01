"use client";

import { FormMessage } from "@/components/forms/form-message";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import {
  STATUS_LABELS,
  TASK_STATUSES,
  type Task,
} from "@/lib/modules/organizzazione/tasks/values";
import { updateTaskAction, type TaskFormState } from "../actions";
import { TaskDetailFields } from "../task-fields";

export function EditTaskForm({ task, areas }: { task: Task; areas: Area[] }) {
  const { state, pending, formProps } =
    useFormAction<TaskFormState>(updateTaskAction);
  const { fieldErrors, saved } = (state ?? {}) as TaskFormState;

  return (
    <form
      {...formProps}
      aria-label="Modifica task"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="id" value={task.id} />
      {/* The key: when the task changes (here, or from a list while this page was hidden) the
          fields start again from what is saved. Without it an old "Da fare" left in this form
          would reopen a task completed elsewhere. Disabled while saving, because that restart
          would drop what is typed meanwhile. */}
      <fieldset
        key={task.updated_at}
        disabled={pending}
        className="flex min-w-0 flex-col gap-4"
      >
        <Field
          label="Titolo"
          name="title"
          required
          autoComplete="off"
          defaultValue={task.title}
          error={fieldErrors?.title}
        />
        <Field
          as="select"
          label="Stato"
          name="status"
          defaultValue={task.status}
          error={fieldErrors?.status}
        >
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </Field>
        <TaskDetailFields areas={areas} defaults={task} errors={fieldErrors} />
      </fieldset>
      <FormMessage message={state?.error} tone="error" />
      <FormMessage message={saved && "Salvato."} tone="info" />
      <Button type="submit" disabled={pending}>
        {pending ? "Salvo…" : "Salva"}
      </Button>
    </form>
  );
}
