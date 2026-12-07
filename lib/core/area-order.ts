// Moving an area up or down. Pure: the repository reads the areas and writes the result.

export type Positioned = { id: string; sort_order: number };

export const DIRECTIONS = ["up", "down"] as const;
export type Direction = (typeof DIRECTIONS)[number];

// `areas` in their order. `order` is the new one; `changes` are the only areas whose number has to
// be written: two, for areas with different numbers. At the end of the list nothing moves.
// Null if the area is not in the list.
//
// The numbers in use stay the same and only change hands, so the archived areas (not in the list)
// keep their place among them. Two areas with the same number (two tabs at once, a write that
// failed) would not move by swapping it: from there on the numbers are made to grow.
export function moveArea<Area extends Positioned>(
  areas: readonly Area[],
  id: string,
  direction: Direction,
): { order: Area[]; changes: Area[] } | null {
  const from = areas.findIndex((area) => area.id === id);
  if (from === -1) return null;
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= areas.length) return { order: [...areas], changes: [] };

  const order = [...areas];
  [order[from], order[to]] = [order[to], order[from]];

  const moved: Area[] = [];
  let last = -Infinity;
  for (const [position, area] of order.entries()) {
    const sort_order = Math.max(areas[position].sort_order, last + 1);
    last = sort_order;
    moved.push({ ...area, sort_order });
  }
  return {
    order: moved,
    changes: moved.filter(
      ({ sort_order }, position) => sort_order !== order[position].sort_order,
    ),
  };
}
