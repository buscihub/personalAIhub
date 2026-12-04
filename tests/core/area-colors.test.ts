import { describe, expect, it } from "vitest";
import {
  AREA_COLORS,
  NEUTRAL_AREA_CLASS,
  areaColorClass,
  isAreaColor,
} from "@/lib/core/area-colors";

describe("AREA_COLORS", () => {
  it("lists the twelve names of ADR-0012, the starting areas first", () => {
    expect(AREA_COLORS).toEqual([
      ...["blue", "green", "amber", "indigo", "slate", "rose", "violet"],
      ...["teal", "cyan", "lime", "orange", "red"],
    ]);
  });
});

// "constructor" and "toString" exist on every object: a plain lookup would find them.
const UNKNOWN = [
  null,
  undefined,
  "",
  "Blue",
  "pink",
  "constructor",
  "toString",
];

describe("isAreaColor", () => {
  it.each(AREA_COLORS)("accepts %s", (color) => {
    expect(isAreaColor(color)).toBe(true);
  });

  it.each(UNKNOWN)("refuses %j", (color) => {
    expect(isAreaColor(color)).toBe(false);
  });
});

describe("areaColorClass", () => {
  it.each(AREA_COLORS)("gives %s its own background and text", (color) => {
    expect(areaColorClass(color)).toBe(
      `bg-area-${color}-bg text-area-${color}-fg`,
    );
  });

  it.each(UNKNOWN)("is neutral for %j", (color) => {
    expect(areaColorClass(color)).toBe(NEUTRAL_AREA_CLASS);
  });
});
