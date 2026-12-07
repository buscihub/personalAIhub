"use client";

import { EditForm, TitleField } from "@/components/forms/edit-form";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import {
  STATUS_LABELS,
  TASK_STATUSES,
  type Task,
} from "@/lib/modules/organizzazione/tasks/values";
import { updateTaskAction } from "../actions";
import { TaskDetailFields } from "../task-fields";

export function EditTaskForm({ task, areas }: { task: Task; areas: Area[] }) {
  return (
    <EditForm label="Modifica task" item={task} action={updateTaskAction}>
      {(errors) => (
        <>
          <TitleField title={task.title} error={errors?.title} />
          <Field
            as="select"
            label="Stato"
            name="status"
            defaultValue={task.status}
            error={errors?.status}
          >
            {/* Skipped only for a task that already is: it is saved as it is, reason included.
                A task is skipped from its button, which asks the reason. Skipped and done exclude
                each other (ADR-0015): a skipped task is not completed, it goes back to Da fare or
                In corso first. */}
            {TASK_STATUSES.filter((status) =>
              task.status === "skipped"
                ? status !== "done"
                : status !== "skipped",
            ).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Field>
          <TaskDetailFields areas={areas} defaults={task} errors={errors} />
        </>
      )}
    </EditForm>
  );
}
