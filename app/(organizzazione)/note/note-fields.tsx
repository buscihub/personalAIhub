import { AreaField } from "@/components/forms/area-fields";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import type { FieldErrors } from "@/lib/core/form-schema";
import type { NoteChanges } from "@/lib/modules/organizzazione/notes/schema";
import {
  KIND_LABELS,
  NOTE_KINDS,
  type Note,
} from "@/lib/modules/organizzazione/notes/values";

// The optional fields, the same when a note is created and when it is edited.
export function NoteDetailFields({
  areas,
  defaults,
  errors,
  rows,
}: {
  areas: Area[];
  defaults: Partial<Pick<Note, "kind" | "area_id" | "url" | "body">>;
  errors: FieldErrors<NoteChanges> | undefined;
  rows: number;
}) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field
          as="select"
          label="Tipo"
          name="kind"
          defaultValue={defaults.kind ?? "note"}
          error={errors?.kind}
        >
          {NOTE_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_LABELS[kind]}
            </option>
          ))}
        </Field>
        <AreaField
          areas={areas}
          areaId={defaults.area_id}
          error={errors?.area_id}
        />
        {/* Not type="url": the browser would stop the form with a message of its own. */}
        <Field
          label="Link"
          name="url"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://"
          defaultValue={defaults.url ?? ""}
          error={errors?.url}
        />
      </div>
      <Field
        as="textarea"
        label="Testo (Markdown)"
        name="body"
        rows={rows}
        defaultValue={defaults.body ?? ""}
        error={errors?.body}
      />
    </>
  );
}
