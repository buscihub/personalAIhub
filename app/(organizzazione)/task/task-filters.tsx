import Form from "next/form";
import Link from "next/link";
import { summaryClass, textActionClass } from "@/components/forms/styles";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { TASKS_PATH } from "@/lib/core/routes";
import {
  ANY_STATUS,
  FILTER_PARAMS,
  NONE,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_STATUSES,
  type TaskFilters as Filters,
} from "@/lib/modules/organizzazione/tasks/values";
import { AreaOptions, PriorityOptions } from "./task-fields";

// A GET form: the filters are in the URL, so a filtered list can be reloaded, bookmarked and
// reached with "back". Closed, because on a phone the fields would push the list off the screen:
// the line that opens it says what is filtering, and the way out is next to it.
export function TaskFilters({
  filters,
  areas,
}: {
  filters: Filters;
  areas: Area[];
}) {
  const active = activeFilters(filters, areas);
  return (
    <div className="flex flex-col">
      <details>
        <summary className={summaryClass}>
          {active.length > 0 ? `Filtri: ${active.join(", ")}` : "Filtri"}
        </summary>
        <Form action={TASKS_PATH} className="flex flex-col gap-4 pt-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              as="select"
              label="Filtra per area"
              name={FILTER_PARAMS.area}
              defaultValue={filters.area ?? ""}
            >
              <option value="">Tutte</option>
              <option value={NONE}>Senza area</option>
              <AreaOptions areas={areas} />
            </Field>
            <Field
              as="select"
              label="Filtra per priorità"
              name={FILTER_PARAMS.priority}
              defaultValue={filters.priority ?? ""}
            >
              <option value="">Tutte</option>
              <PriorityOptions />
              <option value={NONE}>Non valutata</option>
            </Field>
            <Field
              as="select"
              label="Filtra per stato"
              name={FILTER_PARAMS.status}
              defaultValue={filters.status ?? ""}
            >
              <option value="">Da completare</option>
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
              <option value={ANY_STATUS}>Tutti</option>
            </Field>
          </div>
          <Button type="submit" variant="secondary" className="self-start">
            Applica
          </Button>
        </Form>
      </details>
      {active.length > 0 && (
        <Link href={TASKS_PATH} className={textActionClass}>
          Togli i filtri
        </Link>
      )}
    </div>
  );
}

// The active filters in words.
function activeFilters(
  { area, priority, status }: Filters,
  areas: Area[],
): string[] {
  const words: string[] = [];
  if (area === NONE) words.push("senza area");
  else if (area)
    words.push(areas.find(({ id }) => id === area)?.name ?? "area sconosciuta");
  if (priority === NONE) words.push("priorità non valutata");
  else if (priority)
    words.push(`priorità ${PRIORITY_LABELS[priority].toLowerCase()}`);
  if (status === ANY_STATUS) words.push("tutti gli stati");
  else if (status) words.push(STATUS_LABELS[status].toLowerCase());
  return words;
}
