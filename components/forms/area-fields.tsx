import { Field } from "@/components/ui/field";
import type { Area } from "@/lib/core/areas";
import { NONE } from "@/lib/core/filters";

// The area in the forms and in the filters of every list.

function AreaOptions({ areas }: { areas: Area[] }) {
  return areas.map(({ id, name, emoji, archived }) => (
    <option key={id} value={id}>
      {emoji ? `${emoji} ${name}` : name}
      {archived && " (archiviata)"}
    </option>
  ));
}

export function AreaField({
  areas,
  areaId,
  error,
}: {
  areas: Area[];
  areaId: string | null | undefined;
  error: string | undefined;
}) {
  return (
    <Field
      as="select"
      label="Area"
      name="area_id"
      defaultValue={areaId ?? ""}
      error={error}
    >
      <option value="">Senza area</option>
      <AreaOptions areas={areas} />
    </Field>
  );
}

export function AreaFilterField({
  areas,
  name,
  area,
}: {
  areas: Area[];
  name: string;
  area: string | undefined;
}) {
  return (
    <Field
      as="select"
      label="Filtra per area"
      name={name}
      defaultValue={area ?? ""}
    >
      <option value="">Tutte</option>
      <option value={NONE}>Senza area</option>
      <AreaOptions areas={areas} />
    </Field>
  );
}

// The area of a filter in words; null without one.
export function areaFilterWords(
  area: string | undefined,
  areas: Area[],
): string | null {
  if (!area) return null;
  if (area === NONE) return "senza area";
  return areas.find(({ id }) => id === area)?.name ?? "area sconosciuta";
}
