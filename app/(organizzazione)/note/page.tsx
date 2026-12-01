import type { Metadata } from "next";
import { Suspense } from "react";
import { RowLink, rowClass } from "@/components/ui/row-link";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { NONE } from "@/lib/core/filters";
import { NOTES_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { listNotes } from "@/lib/modules/organizzazione/notes/repository";
import { parseNoteFilters } from "@/lib/modules/organizzazione/notes/schema";
import { STATUS_LABELS } from "@/lib/modules/organizzazione/notes/values";
import { NewNoteForm } from "./new-note-form";
import { NoteFilters } from "./note-filters";

export const metadata: Metadata = { title: "Note · Hub personale" };

// Static shell with the title; session, filters (searchParams) and data in the hole (ADR-0008).
export default function NotePage({ searchParams }: PageProps<"/note">) {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Note</h1>
      <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
        <Notes searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Notes({
  searchParams,
}: Pick<PageProps<"/note">, "searchParams">) {
  await requireAal2(NOTES_PATH);
  const filters = parseNoteFilters(await searchParams);
  const [areas, notes] = await Promise.all([listAreas(), listNotes(filters)]);

  const areaById = new Map(areas.map((area) => [area.id, area]));
  const filtered = Object.values(filters).some((value) => value !== undefined);

  return (
    <>
      <NewNoteForm
        areas={selectableAreas(areas)}
        areaId={filters.area === NONE ? null : (filters.area ?? null)}
      />
      <NoteFilters filters={filters} areas={areas} />
      {notes.length === 0 ? (
        <p className="text-muted">
          {filtered
            ? "Nessuna nota con questi filtri."
            : "Nessuna nota da mostrare."}
        </p>
      ) : (
        <ul
          aria-label="Elenco delle note"
          className="overflow-hidden rounded-card border border-border bg-surface"
        >
          {notes.map((note) => (
            <li key={note.id} className={`${rowClass} pl-3`}>
              <RowLink
                title={note.title}
                href={`${NOTES_PATH}/${note.id}`}
                // "Idea" is how a note starts: only the rest is worth saying.
                details={
                  note.status === "idea"
                    ? null
                    : STATUS_LABELS[note.status].toLowerCase()
                }
                area={note.area_id ? areaById.get(note.area_id) : null}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
