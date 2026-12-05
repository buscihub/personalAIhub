import { TaskRow } from "@/components/ui/task-row";
import type { Area } from "@/lib/core/areas";
import { TASKS_PATH } from "@/lib/core/routes";
import type { RomeDate } from "@/lib/core/time";
import { taskDetails } from "@/lib/modules/organizzazione/tasks/details";
import type { Task } from "@/lib/modules/organizzazione/tasks/values";
import { setTaskDoneAction } from "./actions";

// The rows of some tasks, to open and to complete. The check works from any page: its action
// renders again the page it was sent from. A skipped task has no check: it is not completed, it is
// resumed from its page (ADR-0015); its details already say "saltato".
export function TaskList({
  label,
  tasks,
  areas,
  today,
  dueDate = true,
}: {
  label: string;
  tasks: Task[];
  // All of them, the archived ones too: an old task still shows its area.
  areas: Area[];
  // From whoever asked today() (rule 6).
  today: RomeDate;
  // False where the due date is the same for every row, and already said.
  dueDate?: boolean;
}) {
  const areaById = new Map(areas.map((area) => [area.id, area]));
  return (
    <ul
      aria-label={label}
      className="overflow-hidden rounded-card border border-border bg-surface"
    >
      {tasks.map((task) => (
        <TaskRow
          key={task.id}
          id={task.id}
          title={task.title}
          href={`${TASKS_PATH}/${task.id}`}
          done={task.status === "done"}
          {...taskDetails(task, today, { dueDate })}
          area={task.area_id ? areaById.get(task.area_id) : null}
          onCheck={task.status === "skipped" ? undefined : setTaskDoneAction}
        />
      ))}
    </ul>
  );
}
