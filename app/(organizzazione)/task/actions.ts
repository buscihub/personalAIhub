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
  setTaskDone,
  updateTask,
} from "@/lib/modules/organizzazione/tasks/repository";
import {
  createTaskSchema,
  taskChangesSchema,
  taskCheckSchema,
  type TaskChanges,
} from "@/lib/modules/organizzazione/tasks/schema";
import { GONE_MESSAGE } from "./messages";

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
    return result.reason === "not_found"
      ? { error: GONE_MESSAGE }
      : { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  }
  refresh();
  return { saved: { id: result.task.id, title: result.task.title } };
}

// Behind the check of a row: nothing to say back, the list shows the result.
export async function setTaskDoneAction(formData: FormData): Promise<void> {
  await requireAal2(TASKS_PATH);

  const input = taskCheckSchema.safeParse(Object.fromEntries(formData));
  if (input.success) await setTaskDone(input.data.id, input.data.done);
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
