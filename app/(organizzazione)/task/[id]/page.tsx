import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { idSchema } from "@/lib/core/form-schema";
import { TASKS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { isFromInbox } from "@/lib/modules/organizzazione/inbox/repository";
import { getTask } from "@/lib/modules/organizzazione/tasks/repository";
import { returnTaskToInboxAction } from "../../inbox/actions";
import { deleteTaskAction } from "../actions";
import { EditTaskForm } from "./edit-task-form";

// Fixed title: the one of the task is personal, and the metadata would need its own session check.
export const metadata: Metadata = { title: "Modifica task · Hub personale" };

export default function EditTaskPage({ params }: PageProps<"/task/[id]">) {
  return (
    <>
      <Link href={TASKS_PATH} className={textActionClass}>
        ← Tutti i task
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Modifica task</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <EditTask params={params} />
      </Suspense>
    </>
  );
}

async function EditTask({ params }: Pick<PageProps<"/task/[id]">, "params">) {
  const { id } = await params;
  // Only a well-formed id comes back in the URL after the second factor.
  const taskId = idSchema.safeParse(id);
  await requireAal2(
    taskId.success ? `${TASKS_PATH}/${taskId.data}` : TASKS_PATH,
  );
  if (!taskId.success) notFound();

  const [task, areas, fromInbox] = await Promise.all([
    getTask(taskId.data),
    listAreas(),
    isFromInbox("task", taskId.data),
  ]);
  if (!task) notFound();

  return (
    <>
      <EditTaskForm task={task} areas={selectableAreas(areas, task.area_id)} />
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-6">
        {fromInbox && task.status !== "done" && (
          <ConfirmDialog
            triggerLabel="Riporta in Inbox"
            title="Riportare in Inbox?"
            description={`Il task «${task.title}» e le modifiche che hai fatto vengono eliminati: non si può annullare. In Inbox torna la voce da cui è nato, con il suo testo.`}
            confirmLabel="Elimina e riporta"
            fields={{ id: task.id }}
            action={returnTaskToInboxAction}
          />
        )}
        <ConfirmDialog
          triggerLabel="Elimina"
          title="Eliminare il task?"
          description={`«${task.title}» sparisce per sempre: non si può annullare.`}
          confirmLabel="Elimina il task"
          fields={{ id: task.id }}
          action={deleteTaskAction}
        />
      </div>
    </>
  );
}
