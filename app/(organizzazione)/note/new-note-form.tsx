"use client";

import { CreateForm } from "@/components/forms/create-form";
import type { Area } from "@/lib/core/areas";
import { NOTES_PATH } from "@/lib/core/routes";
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
      detailsLabel="Tipo, area, link, testo"
      savedLabel="Aggiunta"
      listPath={NOTES_PATH}
      action={createNoteAction}
    >
      {(errors) => (
        <NoteDetailFields
          areas={areas}
          defaults={{ area_id: areaId }}
          errors={errors}
          rows={8}
        />
      )}
    </CreateForm>
  );
}
