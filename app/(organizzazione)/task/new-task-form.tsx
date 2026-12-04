"use client";

import { CreateForm } from "@/components/forms/create-form";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { TASKS_PATH } from "@/lib/core/routes";
import {
  NEW_TASK_STATUSES,
  STATUS_LABELS,
} from "@/lib/modules/organizzazione/tasks/values";
import { createTaskAction } from "./actions";
import { TaskDetailFields } from "./task-fields";

// `areaId` is the area of the active filter: a task added while looking at "Studio" belongs
// there, and shows up in the list.
export function NewTaskForm({
  areas,
  areaId,
}: {
  areas: Area[];
  areaId: string | null;
}) {
  return (
    <CreateForm
      label="Nuovo task"
      detailsLabel="Stato, area, priorità, scadenza, note"
      savedLabel="Aggiunto"
      listPath={TASKS_PATH}
      action={createTaskAction}
    >
      {(errors) => (
        <>
          <Field
            as="select"
            label="Stato"
            name="status"
            defaultValue={NEW_TASK_STATUSES[0]}
            error={errors?.status}
          >
            {NEW_TASK_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Field>
          <TaskDetailFields
            areas={areas}
            defaults={{ area_id: areaId }}
            errors={errors}
          />
        </>
      )}
    </CreateForm>
  );
}
