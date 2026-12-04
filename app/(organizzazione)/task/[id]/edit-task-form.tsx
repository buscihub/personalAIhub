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
            {TASK_STATUSES.map((status) => (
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
