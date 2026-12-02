import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { Markdown } from "@/components/ui/markdown";
import { AreaBadge } from "@/components/ui/area-badge";
import { ButtonLink } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ExternalLink } from "@/components/ui/external-link";
import { listAreas } from "@/lib/core/areas";
import { idSchema } from "@/lib/core/form-schema";
import { NOTES_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { isFromInbox } from "@/lib/modules/organizzazione/inbox/repository";
import { getNote } from "@/lib/modules/organizzazione/notes/repository";
import {
  KIND_LABELS,
  NOTE_STATUSES,
  STATUS_LABELS,
} from "@/lib/modules/organizzazione/notes/values";
import { returnNoteToInboxAction } from "../../inbox/actions";
import { deleteNoteAction, setNoteStatusAction } from "../actions";

// Fixed title: the one of the note is personal, and the metadata would need its own session check.
export const metadata: Metadata = { title: "Nota · Hub personale" };

// The note as it reads. Editing has its own page: a status button saves and renders again, and
// next to the form it would throw away a text being written.
export default function NoteDetailPage({ params }: PageProps<"/note/[id]">) {
  return (
    <>
      <Link href={NOTES_PATH} className={textActionClass}>
        ← Tutte le note
      </Link>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <NoteDetail params={params} />
      </Suspense>
    </>
  );
}

async function NoteDetail({ params }: Pick<PageProps<"/note/[id]">, "params">) {
  const { id } = await params;
  // Only a well-formed id comes back in the URL after the second factor.
  const noteId = idSchema.safeParse(id);
  await requireAal2(
    noteId.success ? `${NOTES_PATH}/${noteId.data}` : NOTES_PATH,
  );
  if (!noteId.success) notFound();

  const [note, areas, fromInbox] = await Promise.all([
    getNote(noteId.data),
    listAreas(),
    isFromInbox("note", noteId.data),
  ]);
  if (!note) notFound();
  const area = areas.find(({ id }) => id === note.area_id);

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight wrap-break-word">
        {note.title}
      </h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* One form, one button per status: the button used says which (its name and value). */}
        <form action={setNoteStatusAction}>
          <input type="hidden" name="id" value={note.id} />
          <div
            role="group"
            aria-label="Stato"
            className="inline-flex rounded-full border border-border p-0.5"
          >
            {NOTE_STATUSES.map((status) => {
              const current = status === note.status;
              return (
                // The current one is pressed and does nothing: a screen reader says which it is.
                <button
                  key={status}
                  type="submit"
                  name="status"
                  value={status}
                  aria-pressed={current}
                  disabled={current}
                  className="min-h-10 rounded-full px-4 text-sm text-muted not-disabled:hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent"
                >
                  {STATUS_LABELS[status]}
                </button>
              );
            })}
          </div>
        </form>
        <span className="text-sm text-muted">{KIND_LABELS[note.kind]}</span>
        {area && <AreaBadge {...area} />}
      </div>
      {note.url && (
        <ExternalLink
          href={note.url}
          className={`${textActionClass} max-w-full`}
        >
          <span className="min-w-0 wrap-anywhere">{note.url}</span>
        </ExternalLink>
      )}
      {note.body ? (
        <div className="rounded-card border border-border bg-surface p-4">
          <Markdown>{note.body}</Markdown>
        </div>
      ) : (
        <p className="text-muted">Nessun testo.</p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <ButtonLink
          variant="secondary"
          href={`${NOTES_PATH}/${note.id}/modifica`}
        >
          Modifica
        </ButtonLink>
        {fromInbox && note.status !== "archived" && (
          <ConfirmDialog
            triggerLabel="Riporta in Inbox"
            title="Riportare in Inbox?"
            description={`La nota «${note.title}» e le modifiche che hai fatto vengono eliminate: non si può annullare. In Inbox torna la voce da cui è nata, con il suo testo.`}
            confirmLabel="Elimina e riporta"
            fields={{ id: note.id }}
            action={returnNoteToInboxAction}
          />
        )}
        <ConfirmDialog
          triggerLabel="Elimina"
          title="Eliminare la nota?"
          description={`«${note.title}» sparisce per sempre: non si può annullare.`}
          confirmLabel="Elimina la nota"
          fields={{ id: note.id }}
          action={deleteNoteAction}
        />
      </div>
    </>
  );
}
