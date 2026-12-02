"use client";

import { CreateForm } from "@/components/forms/create-form";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { NOTES_PATH } from "@/lib/core/routes";
import {
  NEW_NOTE_STATUSES,
  STATUS_LABELS,
} from "@/lib/modules/organizzazione/notes/values";
import { createNoteAction } from "./actions";
import { NoteDetailFields } from "./note-fields";

// `areaId` is the area of the active filter, as for the tasks.
export function NewNoteForm({
  areas,
  areaId,
}: {
  areas: Area[];
  areaId: string | null;
}) {
  return (
    <CreateForm
      label="Nuova nota"
      detailsLabel="Stato, area, link, testo"
      savedLabel="Aggiunta"
      listPath={NOTES_PATH}
      action={createNoteAction}
    >
      {(errors) => (
        <>
          <Field
            as="select"
            label="Stato"
            name="status"
            defaultValue={NEW_NOTE_STATUSES[0]}
            error={errors?.status}
          >
            {NEW_NOTE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Field>
          <NoteDetailFields
            areas={areas}
            defaults={{ area_id: areaId }}
            errors={errors}
            rows={8}
          />
        </>
      )}
    </CreateForm>
  );
}
