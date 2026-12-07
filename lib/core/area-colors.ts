// The palette of the areas (ADR-0012): `areas.color` holds one of these names, never a hex value.
// The values are in app/globals.css (--color-area-<name>-bg and -fg, light and dark). The first
// seven, in this order, are the colors of the seven starting areas.
export const AREA_COLORS = [
  "blue",
  "green",
  "amber",
  "indigo",
  "slate",
  "rose",
  "violet",
  "teal",
  "cyan",
  "lime",
  "orange",
  "red",
] as const;

export type AreaColor = (typeof AREA_COLORS)[number];

// Record: a color added to the list without its Italian name does not typecheck.
export const AREA_COLOR_LABELS: Record<AreaColor, string> = {
  blue: "Blu",
  green: "Verde",
  amber: "Ambra",
  indigo: "Indaco",
  slate: "Ardesia",
  rose: "Rosa",
  violet: "Viola",
  teal: "Ottanio",
  cyan: "Ciano",
  lime: "Lime",
  orange: "Arancione",
  red: "Rosso",
};

// The database column is free text and may be null: this is the only way from it to AreaColor.
export function isAreaColor(
  value: string | null | undefined,
): value is AreaColor {
  return AREA_COLORS.some((color) => color === value);
}

// Whole class names, written out: Tailwind reads the source as text and generates only the
// classes it finds there. `bg-area-${color}-bg` would compile and paint nothing.
// Record<AreaColor, …>: a color added to the list without its classes does not typecheck.
const AREA_COLOR_CLASSES: Record<AreaColor, string> = {
  blue: "bg-area-blue-bg text-area-blue-fg",
  green: "bg-area-green-bg text-area-green-fg",
  amber: "bg-area-amber-bg text-area-amber-fg",
  indigo: "bg-area-indigo-bg text-area-indigo-fg",
  slate: "bg-area-slate-bg text-area-slate-fg",
  rose: "bg-area-rose-bg text-area-rose-fg",
  violet: "bg-area-violet-bg text-area-violet-fg",
  teal: "bg-area-teal-bg text-area-teal-fg",
  cyan: "bg-area-cyan-bg text-area-cyan-fg",
  lime: "bg-area-lime-bg text-area-lime-fg",
  orange: "bg-area-orange-bg text-area-orange-fg",
  red: "bg-area-red-bg text-area-red-fg",
};

// Neutral look: outlined instead of filled, so it cannot be taken for one of the twelve.
export const NEUTRAL_AREA_CLASS = "text-muted ring-1 ring-border ring-inset";

// No color, or a name that is not (or no longer) in the palette: neutral, never an error.
export function areaColorClass(color: string | null | undefined): string {
  return isAreaColor(color) ? AREA_COLOR_CLASSES[color] : NEUTRAL_AREA_CLASS;
}
