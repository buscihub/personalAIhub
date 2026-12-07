"use client";

import type { ReactNode } from "react";
import { EditForm, TitleField } from "@/components/forms/edit-form";
import type { FormState } from "@/components/forms/form-state";
import type { Area } from "@/lib/core/areas";
import type { FieldErrors } from "@/lib/core/form-schema";
import {
  proposedTitle,
  type InboxItem,
} from "@/lib/modules/organizzazione/inbox/values";
import { NoteDetailFields } from "../../note/note-fields";
import { TaskDetailFields } from "../../task/task-fields";
import { sortToNoteAction, sortToTaskAction } from "../actions";

// The item becomes a task or a note: title proposed from its text, then the area and the other
// fields, the same as in the forms of tasks and notes.

type SortFormProps = { item: InboxItem; areas: Area[] };

export function SortToTaskForm({ item, areas }: SortFormProps) {
  return (
    <SortForm
      item={item}
      label="Smista come task"
      submitLabel="Crea il task"
      action={sortToTaskAction}
    >
      {(errors) => (
        <TaskDetailFields areas={areas} defaults={{}} errors={errors} />
      )}
    </SortForm>
  );
}

export function SortToNoteForm({ item, areas }: SortFormProps) {
  return (
    <SortForm
      item={item}
      label="Smista come nota"
      submitLabel="Crea la nota"
      action={sortToNoteAction}
    >
      {(errors) => (
        <NoteDetailFields
          areas={areas}
          defaults={{}}
          errors={errors}
          rows={8}
        />
      )}
    </SortForm>
  );
}

function SortForm<Values extends { title: string }>({
  item,
  label,
  submitLabel,
  action,
  children,
}: {
  item: InboxItem;
  label: string;
  submitLabel: string;
  action: (formData: FormData) => Promise<FormState<Values>>;
  children: (errors: FieldErrors<Values> | undefined) => ReactNode;
}) {
  const title = proposedTitle(item.text);
  return (
    <>
      {title !== item.text && (
        // The title has one line: the text as it was written stays in sight.
        <p className="rounded-card border border-border bg-surface p-4 wrap-break-word whitespace-pre-line">
          {item.text}
        </p>
      )}
      <EditForm
        label={label}
        item={item}
        submitLabel={submitLabel}
        pendingLabel="Creo…"
        action={action}
      >
        {(errors) => (
          <>
            <TitleField title={title} error={errors?.title} />
            {children(errors)}
          </>
        )}
      </EditForm>
    </>
  );
}
