import type { ComponentProps } from "react";
import { Field } from "@/components/ui/field";
import { AREA_COLORS, AREA_COLOR_LABELS } from "@/lib/core/area-colors";
import type { AreaInput } from "@/lib/core/area-schema";
import type { FieldErrors } from "@/lib/core/form-schema";

type ValueProps<Tag extends "input" | "select"> = Pick<
  ComponentProps<Tag>,
  "value" | "defaultValue" | "onChange"
>;

// Emoji and color, the same when an area is created (proposed while its name is written) and when
// it is edited (as they are: nothing is proposed over what has been chosen).
export function AreaDetailFields({
  emoji,
  color,
  errors,
}: {
  emoji: ValueProps<"input">;
  color: ValueProps<"select">;
  errors: FieldErrors<AreaInput> | undefined;
}) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-4">
      <Field
        label="Emoji"
        name="emoji"
        autoComplete="off"
        error={errors?.emoji}
        {...emoji}
      />
      <Field
        as="select"
        label="Colore"
        name="color"
        error={errors?.color}
        {...color}
      >
        <option value="">Nessuno</option>
        {AREA_COLORS.map((name) => (
          <option key={name} value={name}>
            {AREA_COLOR_LABELS[name]}
          </option>
        ))}
      </Field>
    </div>
  );
}
