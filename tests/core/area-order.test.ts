import { describe, expect, it } from "vitest";
import { moveArea } from "@/lib/core/area-order";

// Task 1.7: moving an area, as numbers. Written as "a1 b2": id and sort_order.

const parse = (text: string) =>
  text
    .split(" ")
    .filter(Boolean)
    .map((area) => ({ id: area[0], sort_order: Number(area.slice(1)) }));
const print = (areas: { id: string; sort_order: number }[]) =>
  areas.map(({ id, sort_order }) => `${id}${sort_order}`).join(" ");

describe("moveArea", () => {
  it.each([
    ["a1 b2 c3", "b", "up", "b1 a2 c3", "b1 a2"],
    ["a1 b2 c3", "b", "down", "a1 c2 b3", "c2 b3"],
    ["a1 b2 c3", "c", "up", "a1 c2 b3", "c2 b3"],
    // The numbers in use only change hands: an archived area with 3 stays where it was.
    ["a1 b2 c4 d9", "c", "down", "a1 b2 d4 c9", "d4 c9"],
    // Equal numbers: the move works all the same, and the numbers are different again.
    ["a0 b0 c0", "a", "down", "b0 a1 c2", "a1 c2"],
    ["a0 b0 c0", "c", "up", "a0 c1 b2", "c1 b2"],
    ["a1 b2 c2 d3", "b", "down", "a1 c2 b3 d4", "b3 d4"],
    ["a-2 b-1", "b", "up", "b-2 a-1", "b-2 a-1"],
  ] as const)("%s: %s %s", (areas, id, direction, order, changes) => {
    const moved = moveArea(parse(areas), id, direction)!;
    expect(print(moved.order)).toBe(order);
    expect(print(moved.changes)).toBe(changes);
  });

  it.each([
    ["a1 b2", "a", "up"],
    ["a1 b2", "b", "down"],
    ["a1", "a", "up"],
    ["a1", "a", "down"],
    // Not even to make equal numbers different.
    ["a0 b0", "a", "up"],
  ] as const)(
    "at the end of the list nothing changes (%s: %s %s)",
    (areas, id, direction) => {
      const moved = moveArea(parse(areas), id, direction)!;
      expect(print(moved.order)).toBe(areas);
      expect(moved.changes).toEqual([]);
    },
  );

  it("is null for an area that is not in the list", () => {
    expect(moveArea(parse("a1"), "z", "up")).toBeNull();
    expect(moveArea([], "z", "up")).toBeNull();
  });

  it("leaves what it was given as it was, and keeps the other fields", () => {
    const areas = Object.freeze([
      Object.freeze({ id: "a", name: "A", sort_order: 1 }),
      Object.freeze({ id: "b", name: "B", sort_order: 2 }),
    ]);
    expect(moveArea(areas, "a", "down")?.changes).toEqual([
      { id: "b", name: "B", sort_order: 1 },
      { id: "a", name: "A", sort_order: 2 },
    ]);
  });
});
