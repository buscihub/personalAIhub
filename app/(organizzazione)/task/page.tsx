import type { Metadata } from "next";
import { Suspense } from "react";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { NONE } from "@/lib/core/filters";
import { TASKS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { today } from "@/lib/core/time";
import { listTasks } from "@/lib/modules/organizzazione/tasks/repository";
import { parseTaskFilters } from "@/lib/modules/organizzazione/tasks/schema";
import { NewTaskForm } from "./new-task-form";
import { TaskFilters } from "./task-filters";
import { TaskList } from "./task-list";

export const metadata: Metadata = { title: "Task · Hub personale" };

// Static shell with the title; session, filters (searchParams) and data in the hole (ADR-0008).
export default function TaskPage({ searchParams }: PageProps<"/task">) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Task</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Tasks searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Tasks({
  searchParams,
}: Pick<PageProps<"/task">, "searchParams">) {
  await requireAal2(TASKS_PATH);
  const filters = parseTaskFilters(await searchParams);
  const [areas, tasks] = await Promise.all([listAreas(), listTasks(filters)]);

  const filtered = Object.values(filters).some((value) => value !== undefined);
  // Request time: requireAal2() has called connection().
  const day = today();

  return (
    <>
      <NewTaskForm
        areas={selectableAreas(areas)}
        areaId={filters.area === NONE ? null : (filters.area ?? null)}
      />
      <TaskFilters filters={filters} areas={areas} />
      {tasks.length === 0 ? (
        <p className="text-muted">
          {filtered
            ? "Nessun task con questi filtri."
            : "Nessun task da completare."}
        </p>
      ) : (
        <TaskList
          label="Elenco dei task"
          tasks={tasks}
          areas={areas}
          today={day}
        />
      )}
    </>
  );
}
