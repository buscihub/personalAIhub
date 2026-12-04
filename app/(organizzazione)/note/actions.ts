"use server";

import { refresh } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import type { FormState } from "@/components/forms/form-state";
import { AREA_REFUSAL_MESSAGES } from "@/components/forms/messages";
import type { ConfirmResult } from "@/components/ui/confirm-dialog";
import { fieldErrors, idSchema } from "@/lib/core/form-schema";
import { NOTES_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import {
  createNote,
  deleteNote,
  setNoteStatus,
  updateNote,
} from "@/lib/modules/organizzazione/notes/repository";
import {
  createNoteSchema,
  noteChangesSchema,
  noteStatusSchema,
  type NoteChanges,
} from "@/lib/modules/organizzazione/notes/schema";
import { GONE_MESSAGE } from "./messages";

// Each action is a public endpoint: session, then validation, then repository, then refresh()
// (see the actions of the tasks).

type NoteFormState = FormState<NoteChanges>;

export async function createNoteAction(
  formData: FormData,
): Promise<NoteFormState> {
  await requireAal2(NOTES_PATH);

  const input = createNoteSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await createNote(input.data);
  if (!result.ok)
    return { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  refresh();
  return { saved: { id: result.note.id, title: result.note.title } };
}

export async function updateNoteAction(
  formData: FormData,
): Promise<NoteFormState> {
  await requireAal2(NOTES_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success) return { error: GONE_MESSAGE };
  const input = noteChangesSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { fieldErrors: fieldErrors(input.error) };

  const result = await updateNote(id.data, input.data);
  if (!result.ok) {
    return result.reason === "not_found"
      ? { error: GONE_MESSAGE }
      : { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  }
  refresh();
  return { saved: { id: result.note.id, title: result.note.title } };
}

// Behind the status buttons of a note's page. Nothing to say back: the page shows the result.
export async function setNoteStatusAction(formData: FormData): Promise<void> {
  await requireAal2(NOTES_PATH);

  const input = noteStatusSchema.safeParse(Object.fromEntries(formData));
  if (input.success) await setNoteStatus(input.data.id, input.data.status);
  refresh();
}

// Behind the confirmation dialog: an error is shown there.
export async function deleteNoteAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(NOTES_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (!id.success || !(await deleteNote(id.data))) {
    return { error: GONE_MESSAGE };
  }
  refresh();
  // replace: "back" must not lead to the page of a note that is gone.
  redirect(NOTES_PATH, RedirectType.replace);
}
