"use client";

import { EditForm } from "@/components/forms/edit-form";
import { Field } from "@/components/ui/field";
import type { InboxItem } from "@/lib/modules/organizzazione/inbox/values";
import { updateItemTextAction } from "../actions";

export function ItemTextForm({ item }: { item: InboxItem }) {
  return (
    <EditForm label="Modifica voce" item={item} action={updateItemTextAction}>
      {(errors) => (
        <Field
          as="textarea"
          label="Testo"
          name="text"
          rows={4}
          required
          autoComplete="off"
          defaultValue={item.text}
          error={errors?.text}
        />
      )}
    </EditForm>
  );
}
