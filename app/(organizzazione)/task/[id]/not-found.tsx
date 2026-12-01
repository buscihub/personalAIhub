import Link from "next/link";
import { textActionClass } from "@/components/forms/styles";
import { TASKS_PATH } from "@/lib/core/routes";

// Same answer for a task that was deleted, never existed or belongs to someone else.
export default function TaskNotFound() {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Task non trovato</h1>
      <p className="text-muted">Forse è stato eliminato.</p>
      <Link href={TASKS_PATH} className={textActionClass}>
        ← Tutti i task
      </Link>
    </>
  );
}
