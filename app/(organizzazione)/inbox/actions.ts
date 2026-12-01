"use server";

import { refresh } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import type { FormState } from "@/components/forms/form-state";
import { AREA_REFUSAL_MESSAGES } from "@/components/forms/messages";
import type { ConfirmResult } from "@/components/ui/confirm-dialog";
import { fieldErrors, idSchema } from "@/lib/core/form-schema";
import {
  DISCARDED_PATH,
  INBOX_PATH,
  NOTES_PATH,
  TASKS_PATH,
} from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import {
  captureItem,
  deleteDiscardedItem,
  discardItem,
  restoreItem,
  returnNoteToInbox,
  returnTaskToInbox,
  sortItemToNote,
  sortItemToTask,
  updateItemText,
  type SortResult,
} from "@/lib/modules/organizzazione/inbox/repository";
import {
  captureSchema,
  itemTextSchema,
  type ItemText,
} from "@/lib/modules/organizzazione/inbox/schema";
import {
  newNoteSchema,
  type NewNote,
} from "@/lib/modules/organizzazione/notes/schema";
import {
  newTaskSchema,
  type NewTask,
} from "@/lib/modules/organizzazione/tasks/schema";
import {
  NOTE_NOT_RETURNABLE_MESSAGE,
  NOT_DISCARDED_MESSAGE,
  NOT_PENDING_MESSAGE,
  TASK_NOT_RETURNABLE_MESSAGE,
} from "./messages";

// Each action is a public endpoint: session, then validation, then repository, then refresh()
// (see the actions of the tasks).

export type CaptureState = {
  error?: string | null;
  textError?: string;
  saved?: boolean;
};

export async function captureAction(formData: FormData): Promise<CaptureState> {
  await requireAal2(INBOX_PATH);

  const input = captureSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { textError: fieldErrors(input.error).text };

  await captureItem(input.data);
  refresh();
  return { saved: true };
}

export async function updateItemTextAction(
  formData: FormData,
): Promise<FormState<ItemText>> {
  await requireAal2(INBOX_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: NOT_PENDING_MESSAGE };
  const input = itemTextSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const { text } = input.data;
  if (!(await updateItemText(id.data, text)))
    return { error: NOT_PENDING_MESSAGE };
  refresh();
  return { saved: { id: id.data, title: text } };
}

export async function sortToTaskAction(
  formData: FormData,
): Promise<FormState<NewTask>> {
  await requireAal2(INBOX_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: NOT_PENDING_MESSAGE };
  const input = newTaskSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  return afterSorting(await sortItemToTask(id.data, input.data));
}

export async function sortToNoteAction(
  formData: FormData,
): Promise<FormState<NewNote>> {
  await requireAal2(INBOX_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: NOT_PENDING_MESSAGE };
  const input = newNoteSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  return afterSorting(await sortItemToNote(id.data, input.data));
}

function afterSorting(result: SortResult): FormState<{ area_id: unknown }> {
  if (!result.ok) {
    return result.reason === "not_pending"
      ? { error: NOT_PENDING_MESSAGE }
      : { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  }
  refresh();
  // Back to what is still to be sorted. replace: "back" must not lead to an item that is done.
  redirect(INBOX_PATH, RedirectType.replace);
}

// Nothing to say back: the list shows the result.
export async function discardItemAction(formData: FormData): Promise<void> {
  await requireAal2(INBOX_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await discardItem(id.data);
  refresh();
}

export async function restoreItemAction(formData: FormData): Promise<void> {
  await requireAal2(DISCARDED_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await restoreItem(id.data);
  refresh();
}

// Behind the confirmation dialog: an error is shown there.
export async function deleteItemAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(DISCARDED_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await deleteDiscardedItem(id.data))) {
    return { error: NOT_DISCARDED_MESSAGE };
  }
  refresh();
  return { error: null };
}

// From the page of the task, behind the confirmation dialog. The id is the one of the task.
export async function returnTaskToInboxAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(TASKS_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await returnTaskToInbox(id.data))) {
    return { error: TASK_NOT_RETURNABLE_MESSAGE };
  }
  refresh();
  // replace: "back" must not lead to the page of a task that is gone.
  redirect(INBOX_PATH, RedirectType.replace);
}

// From the page of the note, behind the confirmation dialog. The id is the one of the note.
export async function returnNoteToInboxAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(NOTES_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await returnNoteToInbox(id.data))) {
    return { error: NOTE_NOT_RETURNABLE_MESSAGE };
  }
  refresh();
  redirect(INBOX_PATH, RedirectType.replace);
}
