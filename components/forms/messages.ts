import type { AreaRefusal } from "@/lib/core/areas";

// When the server did not answer, or failed: nothing the user wrote is wrong.
export const UNEXPECTED_ERROR_MESSAGE =
  "Non è andato a buon fine. Controlla la connessione e riprova.";
// Why an area cannot be given to a task or a note.
export const AREA_REFUSAL_MESSAGES: Record<AreaRefusal, string> = {
  unknown_area: "Quest'area non esiste più: scegline un'altra.",
  archived_area: "Quest'area è archiviata: scegline un'altra.",
};
