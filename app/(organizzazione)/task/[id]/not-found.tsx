import { NotFoundMessage } from "@/components/layout/not-found-message";
import { TASKS_PATH } from "@/lib/core/routes";

export default function TaskNotFound() {
  return (
    <NotFoundMessage
      title="Task non trovato"
      description="Forse è stato eliminato."
      listPath={TASKS_PATH}
      listLabel="Tutti i task"
    />
  );
}
