import { describe, expect, it } from "vitest";
import { AREA_COLORS } from "@/lib/core/area-colors";
import { areaMoveSchema, areaSchema } from "@/lib/core/area-schema";
import { fieldErrors } from "@/lib/core/form-schema";

// Task 1.7: what the forms of the areas may send.

const fields = { name: "Viaggi", emoji: "✈️", color: "teal" };
const errors = (input: unknown) => {
  const result = areaSchema.safeParse(input);
  return result.success ? null : fieldErrors(result.error);
};

describe("areaSchema", () => {
  it("accepts an area; spaces around are not part of it", () => {
    expect(areaSchema.parse(fields)).toEqual(fields);
    expect(
      areaSchema.parse({ ...fields, name: " Vita sociale ", emoji: " ✈️ " }),
    ).toEqual({ ...fields, name: "Vita sociale" });
  });

  it("emoji and color are optional, empty is null", () => {
    expect(areaSchema.parse({ name: "Viaggi", emoji: " ", color: "" })).toEqual(
      { name: "Viaggi", emoji: null, color: null },
    );
  });

  it("keeps upper and lower case as they are: the names are different", () => {
    expect(areaSchema.parse({ ...fields, name: "studio" }).name).toBe("studio");
  });

  it.each(["", "   ", "\t\n"])("refuses the blank name %j", (name) => {
    expect(errors({ ...fields, name })).toEqual({ name: "Scrivi un nome." });
  });

  it.each(["📁", "👨🏻‍💻", "❤️", "❤", "🇮🇹", "1️⃣", "🏳️‍🌈", "☕"])(
    "accepts the emoji %s",
    (emoji) => {
      expect(areaSchema.parse({ ...fields, emoji }).emoji).toBe(emoji);
    },
  );

  it.each(["📁📁", "a", "1", "abc", "📁 x", "<b>", "‍"])(
    "refuses %j as an emoji",
    (emoji) => {
      expect(errors({ ...fields, emoji })).toEqual({
        emoji: "Scegli una sola emoji, oppure lascia vuoto.",
      });
    },
  );

  it.each(AREA_COLORS)("accepts the color %s", (color) => {
    expect(areaSchema.parse({ ...fields, color }).color).toBe(color);
  });

  it.each(["pink", "Blue", "#ff0000", "toString"])(
    "refuses %s as a color",
    (color) => {
      expect(errors({ ...fields, color })).toEqual({
        color: "Scelta non valida.",
      });
    },
  );

  it("refuses a request without a field: it must not erase what is there", () => {
    expect(Object.keys(errors({}) ?? {}).sort()).toEqual([
      "color",
      "emoji",
      "name",
    ]);
  });

  it("lets nothing else through", () => {
    expect(
      areaSchema.parse({ ...fields, archived: "true", sort_order: "1" }),
    ).toEqual(fields);
  });
});

describe("areaMoveSchema", () => {
  const id = "3f2b1c00-0000-4000-8000-000000000001";

  it("accepts up and down", () => {
    for (const direction of ["up", "down"])
      expect(areaMoveSchema.parse({ id, direction })).toEqual({
        id,
        direction,
      });
  });

  it.each([{ id, direction: "left" }, { id }, { id: "1", direction: "up" }])(
    "refuses %j",
    (input) => {
      expect(areaMoveSchema.safeParse(input).success).toBe(false);
    },
  );
});
