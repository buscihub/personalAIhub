"use client";

import { EditForm } from "@/components/forms/edit-form";
import { Field } from "@/components/ui/field";
import { isAreaColor } from "@/lib/core/area-colors";
import type { AreaInput } from "@/lib/core/area-schema";
import type { AreaDetail } from "@/lib/core/areas";
import { updateAreaAction, type AreaFormState } from "../actions";
import { AreaDetailFields } from "../area-fields";
import { RestoreProposal } from "../restore-form";

export function EditAreaForm({ area }: { area: AreaDetail }) {
  return (
    <EditForm<AreaInput, AreaFormState>
      label="Modifica area"
      item={area}
      action={updateAreaAction}
      after={(state, setState) => (
        <RestoreProposal state={state} setState={setState} />
      )}
    >
      {(errors) => (
        <>
          <Field
            label="Nome"
            name="name"
            required
            autoComplete="off"
            defaultValue={area.name}
            error={errors?.name}
          />
          <AreaDetailFields
            emoji={{ defaultValue: area.emoji ?? "" }}
            // A name that is not in the palette is shown neutral everywhere: no color.
            color={{ defaultValue: isAreaColor(area.color) ? area.color : "" }}
            errors={errors}
          />
        </>
      )}
    </EditForm>
  );
}
