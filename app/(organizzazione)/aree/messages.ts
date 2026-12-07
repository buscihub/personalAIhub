export const GONE_MESSAGE = "Quest'area non esiste più.";
export const NAME_TAKEN_MESSAGE = "C'è già un'area con questo nome.";
export const NOT_ACTIVE_MESSAGE = "Quest'area non è più tra le attive.";

// What still uses an area: counted by the repositories of the modules.
export type AreaUse = { tasks: number; notes: number };

// Why an area cannot be deleted, with what uses it now. Zero and zero is possible: what used it
// may be gone between the refusal and the count.
export function inUseMessage({ tasks, notes }: AreaUse): string {
  const parts: string[] = [];
  if (tasks > 0) parts.push(`${tasks} task`);
  if (notes > 0) parts.push(`${notes} ${notes === 1 ? "nota" : "note"}`);
  const users = parts.length > 0 ? parts.join(" e ") : "task o note";
  return `Non si può eliminare: è usata da ${users}. Puoi archiviarla.`;
}
