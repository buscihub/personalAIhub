import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AREA_COLORS } from "@/lib/core/area-colors";
import { areaSchema } from "@/lib/core/area-schema";
import {
  FALLBACK_EMOJI,
  suggestColor,
  suggestEmoji,
} from "@/lib/core/area-suggestions";

// Task 1.7: what is proposed for a new area.

describe("suggestEmoji", () => {
  it.each([
    ["Viaggi", "✈️"],
    ["viaggi", "✈️"],
    ["VIAGGI", "✈️"],
    ["  Viaggi  ", "✈️"],
    ["I miei viaggi", "✈️"],
    ["Palestra/Nuoto", "🏋️"],
    ["Casa, dolce casa", "🏠"],
  ])("finds a word of %j: %s", (name, emoji) => {
    expect(suggestEmoji(name)).toBe(emoji);
  });

  it.each(["Università", "universita", "UNIVERSITÀ", "Università"])(
    "does not care about accents: %j",
    (name) => {
      expect(suggestEmoji(name)).toBe("📚");
    },
  );

  it.each(["", "   ", "Varie", "Zzz", "123", "🚀", "Automazione", "Casata"])(
    "falls back for %j: no word it knows, whole",
    (name) => {
      expect(suggestEmoji(name)).toBe(FALLBACK_EMOJI);
    },
  );

  // "constructor" and "toString" exist on every object: a plain lookup would find them.
  it.each(["constructor", "toString", "__proto__"])(
    "falls back for %s",
    (name) => {
      expect(suggestEmoji(name)).toBe("📁");
    },
  );

  it("lets the first word it knows decide", () => {
    expect(suggestEmoji("Libri di cucina")).toBe("📖");
    expect(suggestEmoji("Cucina: i libri")).toBe("🍳");
  });

  it("gives the seven starting areas the emoji they have", () => {
    const rows = [
      ...readFileSync("supabase/default_areas.sql", "utf8").matchAll(
        /\('([^']+)', '([^']+)', '\w+', \d\)/g,
      ),
    ];
    expect(rows).toHaveLength(7);
    for (const [, name, emoji] of rows) expect(suggestEmoji(name)).toBe(emoji);
  });

  it.each(["Viaggi", "Lavoro", "Famiglia", "Scrittura", "Lingue", "Boh"])(
    "proposes for %s what the form accepts",
    (name) => {
      const emoji = suggestEmoji(name);
      expect(areaSchema.parse({ name, emoji, color: "" }).emoji).toBe(emoji);
    },
  );
});

describe("suggestColor", () => {
  const area = (color: string | null, archived = false) => ({
    color,
    archived,
  });
  const all = AREA_COLORS.map((color) => area(color));

  it("starts from the first color of the palette", () => {
    expect(suggestColor([])).toBe("blue");
  });

  it("proposes the first one that no active area has", () => {
    expect(suggestColor(all.slice(0, 7))).toBe("teal");
    expect(suggestColor([area("blue"), area("amber")])).toBe("green");
    expect(suggestColor([area("red"), area("green")])).toBe("blue");
  });

  it("does not count the archived areas", () => {
    expect(suggestColor([area("blue", true), area("green")])).toBe("blue");
  });

  it("ignores no color, and a color that is not in the palette", () => {
    expect(suggestColor([area(null), area("pink"), area("Blue")])).toBe("blue");
  });

  it("with every color taken proposes the least used, the first of them", () => {
    expect(suggestColor(all)).toBe("blue");
    expect(suggestColor([...all, area("blue")])).toBe("green");
    expect(
      suggestColor([
        ...all,
        ...all.filter(({ color }) => color !== "cyan" && color !== "red"),
      ]),
    ).toBe("cyan");
  });

  it("with every color taken an archived area still does not count", () => {
    expect(suggestColor([...all, area("blue", true)])).toBe("blue");
  });
});
