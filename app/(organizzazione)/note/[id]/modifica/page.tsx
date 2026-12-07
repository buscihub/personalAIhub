import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { textActionClass } from "@/components/forms/styles";
import { listAreas, selectableAreas } from "@/lib/core/areas";
import { idSchema } from "@/lib/core/form-schema";
import { NOTES_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";
import { getNote } from "@/lib/modules/organizzazione/notes/repository";
import { EditNoteForm } from "./edit-note-form";

export const metadata: Metadata = { title: "Modifica nota · Hub personale" };

export default function EditNotePage({
  params,
}: PageProps<"/note/[id]/modifica">) {
  return (
    <Suspense fallback={<p className="text-muted">Caricamento…</p>}>
      <EditNote params={params} />
    </Suspense>
  );
}

async function EditNote({
  params,
}: Pick<PageProps<"/note/[id]/modifica">, "params">) {
  const { id } = await params;
  // Only a well-formed id comes back in the URL after the second factor.
  const noteId = idSchema.safeParse(id);
  await requireAal2(
    noteId.success ? `${NOTES_PATH}/${noteId.data}/modifica` : NOTES_PATH,
  );
  if (!noteId.success) notFound();

  const [note, areas] = await Promise.all([getNote(noteId.data), listAreas()]);
  if (!note) notFound();

  return (
    <>
      <Link href={`${NOTES_PATH}/${note.id}`} className={textActionClass}>
        ← Leggi la nota
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Modifica nota</h1>
      <EditNoteForm note={note} areas={selectableAreas(areas, note.area_id)} />
    </>
  );
}
