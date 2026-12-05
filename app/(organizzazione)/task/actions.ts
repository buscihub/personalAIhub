"use server";

import { refresh } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import type { FormState } from "@/components/forms/form-state";
import { AREA_REFUSAL_MESSAGES } from "@/components/forms/messages";
import type { ConfirmResult } from "@/components/ui/confirm-dialog";
import { fieldErrors, idSchema } from "@/lib/core/form-schema";
import { TASKS_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import {
  createTask,
  deleteTask,
  resumeTask,
  setTaskDone,
  skipTask,
  updateTask,
} from "@/lib/modules/organizzazione/tasks/repository";
import {
  createTaskSchema,
  taskChangesSchema,
  taskCheckSchema,
  taskSkipSchema,
  type TaskChanges,
} from "@/lib/modules/organizzazione/tasks/schema";
import {
  GONE_MESSAGE,
  NOT_OPEN_MESSAGE,
  STATUS_CHANGED_MESSAGE,
} from "./messages";

// Each action is a public endpoint: session, then validation, then repository, then refresh().
// refresh() renders the current page again and makes the pages already visited be read again;
// there is no data cache to invalidate (ADR-0008).

type TaskFormState = FormState<TaskChanges>;

export async function createTaskAction(
  formData: FormData,
): Promise<TaskFormState> {
  await requireAal2(TASKS_PATH);

  const input = createTaskSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await createTask(input.data);
  if (!result.ok)
    return { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  refresh();
  return { saved: { id: result.task.id, title: result.task.title } };
}

export async function updateTaskAction(
  formData: FormData,
): Promise<TaskFormState> {
  await requireAal2(TASKS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: GONE_MESSAGE };
  const input = taskChangesSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await updateTask(id.data, input.data);
  if (!result.ok) {
    if (result.reason === "not_found") return { error: GONE_MESSAGE };
    if (result.reason === "not_allowed")
      return { error: STATUS_CHANGED_MESSAGE };
    return { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  }
  refresh();
  return { saved: { id: result.task.id, title: result.task.title } };
}

// Behind the check of a row: nothing to say back, the list shows the result. A refusal too (a task
// skipped or deleted meanwhile from another page): the refreshed list shows the task as it is now.
export async function setTaskDoneAction(formData: FormData): Promise<void> {
  await requireAal2(TASKS_PATH);

  const input = taskCheckSchema.safeParse(Object.fromEntries(formData));
  if (input.success) await setTaskDone(input.data.id, input.data.done);
  refresh();
}

// Behind the dialog of "Salta", which asks the reason: an error is shown there.
export async function skipTaskAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(TASKS_PATH);

  const input = taskSkipSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: GONE_MESSAGE };
  const result = await skipTask(input.data.id, input.data.reason);
  if (!result.ok) {
    return {
      error: result.reason === "not_found" ? GONE_MESSAGE : NOT_OPEN_MESSAGE,
    };
  }
  refresh();
  return { error: null };
}

// Behind "Riprendi": nothing to say back, the page shows the task as it is now (resumed, or
// changed meanwhile from another page).
export async function resumeTaskAction(formData: FormData): Promise<void> {
  await requireAal2(TASKS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await resumeTask(id.data);
  refresh();
}

// Behind the confirmation dialog: an error is shown there.
export async function deleteTaskAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(TASKS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await deleteTask(id.data))) {
    return { error: GONE_MESSAGE };
  }
  refresh();
  // replace: "back" must not lead to the page of a task that is gone.
  redirect(TASKS_PATH, RedirectType.replace);
}
