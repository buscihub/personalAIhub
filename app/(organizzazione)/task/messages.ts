export const GONE_MESSAGE = "Questo task non esiste più.";
// Skipping a task that, meanwhile, was completed or skipped from another page.
export const NOT_OPEN_MESSAGE =
  "Questo task non è più aperto: ricarica la pagina per vederlo com'è ora.";
// Saving from an old page a status the task can no longer take: Saltato for a task resumed or
// completed meanwhile, Completato for a task skipped meanwhile (ADR-0015).
export const STATUS_CHANGED_MESSAGE =
  "Lo stato di questo task è cambiato nel frattempo: ricarica la pagina per vederlo com'è ora.";
