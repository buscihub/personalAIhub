import { APP_TIME_ZONE, startOfRomeDay, type RomeDate } from "@/lib/core/time";
import { PRIORITY_LABELS, type Task } from "./values";

const dayFormat = (year: boolean) =>
  new Intl.DateTimeFormat("it-IT", {
    timeZone: APP_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
const shortDay = dayFormat(false);
const shortDayWithYear = dayFormat(true);

// "oggi", "gio 3 dic", and the year only when it is not the current one.
export function formatDueDate(day: RomeDate, today: RomeDate): string {
  if (day === today) return "oggi";
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? shortDay : shortDayWithYear).format(startOfRomeDay(day));
}

// The second line of a task in a list, and whether it is late. `today` comes from the caller
// (rule 6: today() of lib/core/time.ts). ISO days compare correctly as text.
export function taskDetails(
  task: Pick<Task, "status" | "priority" | "due_date">,
  today: RomeDate,
): { details: string | null; late: boolean } {
  const parts: string[] = [];
  if (task.due_date) parts.push(formatDueDate(task.due_date, today));
  if (task.priority)
    parts.push(`priorità ${PRIORITY_LABELS[task.priority].toLowerCase()}`);
  if (task.status === "in_progress") parts.push("in corso");
  return {
    details: parts.length > 0 ? parts.join(", ") : null,
    late:
      task.status !== "done" && task.due_date !== null && task.due_date < today,
  };
}
