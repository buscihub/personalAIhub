"use client";

import { CreateForm } from "@/components/forms/create-form";
import type { Area } from "@/lib/core/areas";
import { TASKS_PATH } from "@/lib/core/routes";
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
      detailsLabel="Area, priorità, scadenza, note"
      savedLabel="Aggiunto"
      listPath={TASKS_PATH}
      action={createTaskAction}
    >
      {(errors) => (
        <TaskDetailFields
          areas={areas}
          defaults={{ area_id: areaId }}
          errors={errors}
        />
      )}
    </CreateForm>
  );
}
