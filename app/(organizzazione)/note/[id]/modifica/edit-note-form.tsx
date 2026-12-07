"use client";

import { EditForm, TitleField } from "@/components/forms/edit-form";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import {
  NOTE_STATUSES,
  STATUS_LABELS,
  type Note,
} from "@/lib/modules/organizzazione/notes/values";
import { updateNoteAction } from "../../actions";
import { NoteDetailFields } from "../../note-fields";

export function EditNoteForm({ note, areas }: { note: Note; areas: Area[] }) {
  return (
    <EditForm label="Modifica nota" item={note} action={updateNoteAction}>
      {(errors) => (
        <>
          <TitleField title={note.title} error={errors?.title} />
          <Field
            as="select"
            label="Stato"
            name="status"
            defaultValue={note.status}
            error={errors?.status}
          >
            {/* Abbandonata only for a note that already is: it is saved as it is, reason
                included. A note is abandoned from its page, which asks the reason. */}
            {NOTE_STATUSES.filter(
              (status) => status !== "abandoned" || note.status === "abandoned",
            ).map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Field>
          <NoteDetailFields
            areas={areas}
            defaults={note}
            errors={errors}
            rows={16}
          />
        </>
      )}
    </EditForm>
  );
}
