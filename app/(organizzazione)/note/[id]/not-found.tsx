import { NotFoundMessage } from "@/components/layout/not-found-message";
import { NOTES_PATH } from "@/lib/core/routes";

// For the page that reads the note and for the one that edits it.
export default function NoteNotFound() {
  return (
    <NotFoundMessage
      title="Nota non trovata"
      description="Forse è stata eliminata."
      listPath={NOTES_PATH}
      listLabel="Tutte le note"
    />
  );
}
