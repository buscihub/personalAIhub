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
import { Field } from "@/components/ui/field";
import { listAreas } from "@/lib/core/areas";
import { idSchema } from "@/lib/core/form-schema";
import { NOTES_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { isFromInbox } from "@/lib/modules/organizzazione/inbox/repository";
import { getNote } from "@/lib/modules/organizzazione/notes/repository";
import {
  KIND_LABELS,
  STATUS_LABELS,
} from "@/lib/modules/organizzazione/notes/values";
import { returnNoteToInboxAction } from "../../inbox/actions";
import {
  abandonNoteAction,
  activateNoteAction,
  deleteNoteAction,
} from "../actions";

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
  const abandoned = note.status === "abandoned";

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight wrap-break-word">
        {note.title}
      </h1>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* One button per status; the current one is pressed and does nothing, so a screen
            reader says which it is. "Attiva" is a form of its own (it works without JavaScript);
            "Abbandonata" asks first, with an optional reason (ADR-0015, ADR-0016). */}
        <div
          role="group"
          aria-label="Stato"
          className="inline-flex items-center gap-1 rounded-full border border-border p-0.5"
        >
          {abandoned ? (
            <form action={activateNoteAction}>
              <input type="hidden" name="id" value={note.id} />
              <button
                type="submit"
                aria-pressed={false}
                className={STATUS_BUTTON_CLASS}
              >
                {STATUS_LABELS.active}
              </button>
            </form>
          ) : (
            <CurrentStatus label={STATUS_LABELS.active} />
          )}
          {abandoned ? (
            <CurrentStatus label={STATUS_LABELS.abandoned} />
          ) : (
            <ConfirmDialog
              variant="default"
              triggerLabel={STATUS_LABELS.abandoned}
              title="Abbandonare la nota?"
              description={`«${note.title}» esce dalla lista e la ritrovi col filtro Abbandonate. Puoi renderla di nuovo attiva quando vuoi.`}
              confirmLabel="Abbandona la nota"
              fields={{ id: note.id }}
              action={abandonNoteAction}
            >
              <Field as="textarea" label="Motivo (facoltativo)" name="reason" />
            </ConfirmDialog>
          )}
        </div>
        <span className="text-sm text-muted">{KIND_LABELS[note.kind]}</span>
        {area && <AreaBadge {...area} />}
      </div>
      {abandoned && (
        <p className="wrap-break-word whitespace-pre-line text-muted">
          {note.abandon_reason
            ? `Abbandonata: ${note.abandon_reason}`
            : "Abbandonata, senza motivo."}
        </p>
      )}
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
        {fromInbox && !abandoned && (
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

const STATUS_BUTTON_CLASS =
  "min-h-10 rounded-full px-4 text-sm text-muted not-disabled:hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent";

function CurrentStatus({ label }: { label: string }) {
  return (
    <button type="button" aria-pressed disabled className={STATUS_BUTTON_CLASS}>
      {label}
    </button>
  );
}
