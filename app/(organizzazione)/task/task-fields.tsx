import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import type { TaskFieldErrors } from "@/lib/modules/organizzazione/tasks/schema";
import {
  PRIORITY_LABELS,
  TASK_PRIORITIES,
  type Task,
} from "@/lib/modules/organizzazione/tasks/values";

export function AreaOptions({ areas }: { areas: Area[] }) {
  return areas.map(({ id, name, emoji, archived }) => (
    <option key={id} value={id}>
      {emoji ? `${emoji} ${name}` : name}
      {archived && " (archiviata)"}
    </option>
  ));
}

export function PriorityOptions() {
  return TASK_PRIORITIES.map((priority) => (
    <option key={priority} value={priority}>
      {PRIORITY_LABELS[priority]}
    </option>
  ));
}

// The optional fields, the same when a task is created and when it is edited.
export function TaskDetailFields({
  areas,
  defaults,
  errors,
}: {
  areas: Area[];
  defaults: Partial<Pick<Task, "area_id" | "priority" | "due_date" | "notes">>;
  errors: TaskFieldErrors | undefined;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          as="select"
          label="Area"
          name="area_id"
          defaultValue={defaults.area_id ?? ""}
          error={errors?.area_id}
        >
          <option value="">Senza area</option>
          <AreaOptions areas={areas} />
        </Field>
        <Field
          as="select"
          label="Priorità"
          name="priority"
          defaultValue={defaults.priority ?? ""}
          error={errors?.priority}
        >
          <option value="">Non valutata</option>
          <PriorityOptions />
        </Field>
        <Field
          label="Scadenza"
          name="due_date"
          type="date"
          defaultValue={defaults.due_date ?? ""}
          error={errors?.due_date}
        />
      </div>
      <Field
        as="textarea"
        label="Note"
        name="notes"
        rows={4}
        defaultValue={defaults.notes ?? ""}
        error={errors?.notes}
      />
    </>
  );
}
