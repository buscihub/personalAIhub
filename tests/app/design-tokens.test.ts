import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AREA_COLORS } from "@/lib/core/area-colors";
import {
  contrast,
  over,
  parseHex,
  saturate,
  type Rgba,
} from "@/tests/helpers/contrast";

// Task 1.8 (ADR-0012): the tokens of app/globals.css are complete in both themes and readable.
// The values are read from the file, so they cannot drift from what the app uses.

const css = readFileSync("app/globals.css", "utf8");

// The text between the braces that open after `marker`.
function block(marker: RegExp): string {
  const match = marker.exec(css);
  if (!match) throw new Error(`${marker} not found in globals.css`);
  const start = match.index + match[0].length;
  let depth = 1;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i);
  }
  throw new Error(`${marker} is not closed`);
}

function colors(source: string): Record<string, string> {
  return Object.fromEntries(
    [...source.matchAll(/--color-([a-z-]+):\s*([^;]+);/g)].map(
      ([, name, value]) => [name, value],
    ),
  );
}

const light = colors(block(/@theme\s*{/));
const darkOverrides = colors(
  block(/@media \(prefers-color-scheme: dark\)\s*{\s*:root\s*{/),
);

// Same value in both themes on purpose: the QR code must stay on white to be scanned.
const SAME_IN_BOTH = ["qr"];

const themes = { light, dark: { ...light, ...darkOverrides } };
const themeNames = ["light", "dark"] as const;

describe("tokens", () => {
  it("has the same tokens in the two themes", () => {
    const expected = Object.keys(light).filter(
      (name) => !SAME_IN_BOTH.includes(name),
    );
    expect(Object.keys(darkOverrides).sort()).toEqual(expected.sort());
  });

  it.each(AREA_COLORS)(
    "has background and text of the area color %s",
    (name) => {
      for (const theme of [light, darkOverrides]) {
        expect(theme[`area-${name}-bg`]).toMatch(/^#[0-9a-f]{6}$/);
        expect(theme[`area-${name}-fg`]).toMatch(/^#[0-9a-f]{6}$/);
      }
    },
  );

  it("has no area color outside the palette", () => {
    const names = Object.keys(light).filter((name) => name.startsWith("area-"));
    expect(names).toHaveLength(AREA_COLORS.length * 2);
  });

  it("drops Tailwind's own palette", () => {
    expect(block(/@theme\s*{/)).toContain("--color-*: initial;");
  });
});

describe.each(themeNames)("contrast, %s theme", (themeName) => {
  const theme = themes[themeName];
  const color = (name: string): Rgba => {
    if (!(name in theme)) throw new Error(`no token ${name}`);
    return parseHex(theme[name]);
  };
  const TEXT = 4.5;
  const GRAPHICS = 3;

  // The page background as it can be seen: plain, or under one or both of its lights.
  const background = color("background");
  const withCyan = over(color("glow-cyan"), background);
  const pages = [
    background,
    withCyan,
    over(color("glow-violet"), background),
    over(color("glow-violet"), withCyan),
  ];
  const worst = (text: Rgba, backgrounds: Rgba[]) =>
    Math.min(...backgrounds.map((b) => contrast(text, b)));

  it.each(["foreground", "muted", "accent", "danger"])(
    "%s is readable on the page and on panels",
    (name) => {
      expect(
        worst(color(name), [...pages, color("surface")]),
      ).toBeGreaterThanOrEqual(TEXT);
    },
  );

  it("text on the accent, and accent on its tint", () => {
    expect(
      contrast(color("on-accent"), color("accent")),
    ).toBeGreaterThanOrEqual(TEXT);
    expect(
      contrast(color("accent"), color("accent-soft")),
    ).toBeGreaterThanOrEqual(TEXT);
  });

  it.each(AREA_COLORS)("area color %s", (name) => {
    expect(
      contrast(color(`area-${name}-fg`), color(`area-${name}-bg`)),
    ).toBeGreaterThanOrEqual(TEXT);
  });

  it("focus ring and outline of the controls stand out (3:1)", () => {
    for (const name of ["focus", "muted", "danger"])
      expect(
        worst(color(name), [...pages, color("surface")]),
      ).toBeGreaterThanOrEqual(GRAPHICS);
    expect(
      contrast(color("focus"), color("accent-soft")),
    ).toBeGreaterThanOrEqual(GRAPHICS);
  });

  // Worst case of the glass: every opaque token fills the area behind it, backgrounds and text
  // colors alike, as it is and after the saturation of backdrop-filter. The blur only mixes these
  // colors with each other: a full block of one of them is worse than any real content.
  describe("on glass", () => {
    const glass = color("glass");
    const saturation = Number(/saturate\(([\d.]+)\)/.exec(css)?.[1]);
    // White around the QR code is on a page with no glass at all.
    const behind = Object.keys(theme)
      .filter((name) => name !== "qr")
      .map(color)
      .filter((c) => c[3] === 1)
      .concat(pages);
    const through = (c: Rgba) => [
      over(glass, c),
      over(glass, saturate(c, saturation)),
    ];
    const bars = behind.flatMap(through);
    const dialogs = behind.map((c) => over(color("scrim"), c)).flatMap(through);

    it("is really transparent, and its saturation is known", () => {
      expect(glass[3]).toBeLessThan(1);
      expect(saturation).toBeGreaterThan(0);
    });

    // The panel of the menu "Altro" is like a bar: nothing between it and the page.
    it.each(["foreground", "muted", "accent", "danger"])(
      "%s on a bar",
      (name) => {
        expect(worst(color(name), bars)).toBeGreaterThanOrEqual(TEXT);
      },
    );

    it.each(["foreground", "muted", "accent", "danger"])(
      "%s on a dialog",
      (name) => {
        expect(worst(color(name), dialogs)).toBeGreaterThanOrEqual(TEXT);
      },
    );

    it("focus ring (3:1)", () => {
      expect(
        worst(color("focus"), [...bars, ...dialogs]),
      ).toBeGreaterThanOrEqual(GRAPHICS);
    });
  });
});

// Components use the tokens, never raw colors (ADR-0007, ADR-0012).
const RAW_COLORS = [
  // Hex values, also in Tailwind's arbitrary form (bg-[#fff]). "#contenuto" is not one.
  /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})(?![\w-])/i,
  // CSS color functions.
  /\b(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color-mix|color)\(/,
  // Tailwind's palette: text-white, bg-red-600. The area tokens (bg-area-red-bg) are not.
  /\b(?:bg|text|border(?:-[xytrblse])?|outline|ring|fill|stroke|from|via|to|shadow|accent|caret|decoration|divide|placeholder)-(?:white|black|(?:slate|gray|zinc|neutral|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/,
  // A token made transparent on text: its contrast is no longer the one measured above.
  /\btext-[a-z-]+\/\d/,
];
const rawColor = (source: string) =>
  RAW_COLORS.map((pattern) => pattern.exec(source)?.[0]).find(Boolean);

describe("raw colors", () => {
  it.each([
    'className="text-white"',
    'className="hover:bg-red-600"',
    'className="border-t-black"',
    'className="bg-[#fff]"',
    'className="text-muted/60"',
    'fill="#1a2b3c"',
    'color: "rgb(0 0 0)"',
  ])("the check finds %s", (source) => {
    expect(rawColor(source)).toBeDefined();
  });

  it.each([
    'href="#contenuto"',
    'className="bg-area-red-bg text-area-red-fg"',
    'className="border-transparent fill-none stroke-current"',
  ])("the check accepts %s", (source) => {
    expect(rawColor(source)).toBeUndefined();
  });

  const files = ["app", "components", "lib"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => `${folder}/${file}`),
  );

  it.each(files)("%s has none", (file) => {
    expect(rawColor(readFileSync(file, "utf8"))).toBeUndefined();
  });
});
