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
  noteAbandonSchema,
  noteChangesSchema,
  type NoteChanges,
} from "@/lib/modules/organizzazione/notes/schema";
import {
  GONE_MESSAGE,
  NOT_ACTIVE_MESSAGE,
  STATUS_CHANGED_MESSAGE,
} from "./messages";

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
    if (result.reason === "not_found") return { error: GONE_MESSAGE };
    if (result.reason === "not_allowed")
      return { error: STATUS_CHANGED_MESSAGE };
    return { fieldErrors: { area_id: AREA_REFUSAL_MESSAGES[result.reason] } };
  }
  refresh();
  return { saved: { id: result.note.id, title: result.note.title } };
}

// Behind the dialog of "Abbandonata", which asks the reason: an error is shown there.
export async function abandonNoteAction(
  formData: FormData,
): Promise<ConfirmResult> {
  await requireAal2(NOTES_PATH);

  const input = noteAbandonSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) return { error: GONE_MESSAGE };
  const result = await setNoteStatus(input.data.id, {
    status: "abandoned",
    reason: input.data.reason,
  });
  if (!result.ok) {
    return {
      error: result.reason === "not_found" ? GONE_MESSAGE : NOT_ACTIVE_MESSAGE,
    };
  }
  refresh();
  return { error: null };
}

// Behind "Attiva" on the page of an abandoned note: nothing to say back, the page shows the note
// as it is now (active again, or changed meanwhile from another page).
export async function activateNoteAction(formData: FormData): Promise<void> {
  await requireAal2(NOTES_PATH);

  const id = idSchema.safeParse(formData.get("id"));
  if (id.success) await setNoteStatus(id.data, { status: "active" });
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
