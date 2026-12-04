"use client";

import { FormMessage } from "@/components/forms/form-message";
import { useFormAction } from "@/components/forms/use-form-action";
import { rowClass } from "@/components/ui/row-link";
import type { Direction } from "@/lib/core/area-order";
import type { Area } from "@/lib/core/areas";
import { moveAreaAction, type MoveState } from "./actions";
import { AreaLink } from "./area-link";

// The active areas, to open and to put in order. Two plain buttons and no dragging: they work the
// same with finger, keyboard and screen reader. One move at a time for the whole list: what the
// next one starts from is on screen. The place reached is said (and announced) below the list: above
// it would push the buttons away from the finger.
export function ActiveAreas({ areas }: { areas: Area[] }) {
  const { state, pending, formProps } = useFormAction(moveAreaAction);
  const { moved } = (state ?? {}) as MoveState;

  const moveButton = (
    { id, name }: Area,
    direction: Direction,
    atTheEnd: boolean,
  ) => (
    <form {...formProps}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      {/* aria-disabled, not disabled: the button that takes an area to the end of the list must
          not lose the focus. Pressed there, it moves nothing and says the place again. */}
      <button
        type="submit"
        aria-label={`Sposta ${direction === "up" ? "su" : "giù"}: ${name}`}
        aria-disabled={atTheEnd || pending}
        className="flex size-11 items-center justify-center rounded-full text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-disabled:opacity-40"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 fill-none stroke-current stroke-2"
        >
          <path
            d={
              direction === "up" ? "M8 13V3M4 7l4-4 4 4" : "M8 3v10M4 9l4 4 4-4"
            }
          />
        </svg>
      </button>
    </form>
  );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-muted">Attive</h2>
      <ul
        aria-label="Aree attive"
        className="overflow-hidden rounded-card border border-border bg-surface"
      >
        {areas.map((area, position) => (
          <li key={area.id} className={`${rowClass} pl-3`}>
            <AreaLink area={area} />
            {moveButton(area, "up", position === 0)}
            {moveButton(area, "down", position === areas.length - 1)}
          </li>
        ))}
      </ul>
      <FormMessage message={state?.error} tone="error" />
      <FormMessage
        message={
          moved &&
          `${moved.name}: posizione ${moved.position} di ${moved.total}.`
        }
        tone="info"
      />
    </section>
  );
}
