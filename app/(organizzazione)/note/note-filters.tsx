import {
  AreaFilterField,
  areaFilterWords,
} from "@/components/forms/area-fields";
import { FilterPanel } from "@/components/forms/filter-panel";
import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { ANY_STATUS } from "@/lib/core/filters";
import { NOTES_PATH } from "@/lib/core/routes";
import {
  FILTER_PARAMS,
  KIND_LABELS,
  NOTE_KINDS,
  STATUS_LABELS,
  type NoteFilters as Filters,
} from "@/lib/modules/organizzazione/notes/values";

export function NoteFilters({
  filters,
  areas,
}: {
  filters: Filters;
  areas: Area[];
}) {
  return (
    <FilterPanel listPath={NOTES_PATH} active={activeFilters(filters, areas)}>
      <AreaFilterField
        areas={areas}
        name={FILTER_PARAMS.area}
        area={filters.area}
      />
      <Field
        as="select"
        label="Filtra per tipo"
        name={FILTER_PARAMS.kind}
        defaultValue={filters.kind ?? ""}
      >
        <option value="">Tutti i tipi</option>
        {NOTE_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {KIND_LABELS[kind]}
          </option>
        ))}
      </Field>
      {/* No "active" here: it is what the list shows without a filter. */}
      <Field
        as="select"
        label="Filtra per stato"
        name={FILTER_PARAMS.status}
        defaultValue={filters.status === "active" ? "" : (filters.status ?? "")}
      >
        <option value="">Attive</option>
        <option value="archived">{STATUS_LABELS.archived}</option>
        <option value={ANY_STATUS}>Tutte</option>
      </Field>
    </FilterPanel>
  );
}

// The active filters in words.
function activeFilters(
  { area, kind, status }: Filters,
  areas: Area[],
): string[] {
  const words: string[] = [];
  const areaWords = areaFilterWords(area, areas);
  if (areaWords) words.push(areaWords);
  if (kind) words.push(KIND_LABELS[kind].toLowerCase());
  if (status === ANY_STATUS) words.push("tutti gli stati");
  else if (status) words.push(STATUS_LABELS[status].toLowerCase());
  return words;
}
