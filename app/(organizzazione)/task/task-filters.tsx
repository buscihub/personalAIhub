import {
  AreaFilterField,
  areaFilterWords,
} from "@/components/forms/area-fields";
import { FilterPanel } from "@/components/forms/filter-panel";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { ANY_STATUS, NONE } from "@/lib/core/filters";
import { TASKS_PATH } from "@/lib/core/routes";
import {
  FILTER_PARAMS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_STATUSES,
  type TaskFilters as Filters,
} from "@/lib/modules/organizzazione/tasks/values";
import { PriorityOptions } from "./task-fields";

export function TaskFilters({
  filters,
  areas,
}: {
  filters: Filters;
  areas: Area[];
}) {
  const active = activeFilters(filters, areas);
  return (
    <FilterPanel listPath={TASKS_PATH} active={active}>
      <AreaFilterField
        areas={areas}
        name={FILTER_PARAMS.area}
        area={filters.area}
      />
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
        <option value="">Da fare e in corso</option>
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
        <option value={ANY_STATUS}>Tutti</option>
      </Field>
    </FilterPanel>
  );
}

// The active filters in words.
function activeFilters(
  { area, priority, status }: Filters,
  areas: Area[],
): string[] {
  const words: string[] = [];
  const areaWords = areaFilterWords(area, areas);
  if (areaWords) words.push(areaWords);
  if (priority === NONE) words.push("priorità non valutata");
  else if (priority)
    words.push(`priorità ${PRIORITY_LABELS[priority].toLowerCase()}`);
  if (status === ANY_STATUS) words.push("tutti gli stati");
  else if (status) words.push(STATUS_LABELS[status].toLowerCase());
  return words;
}
