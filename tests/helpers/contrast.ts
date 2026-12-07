// Color arithmetic for the design tests: what is drawn on the screen, and its WCAG contrast.

// Red, green, blue (0-255) and alpha (0-1).
export type Rgba = readonly [number, number, number, number];

export function parseHex(hex: string): Rgba {
  if (!/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex))
    throw new Error(`not a #rrggbb or #rrggbbaa color: ${hex}`);
  const byte = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return [byte(1), byte(3), byte(5), hex.length === 9 ? byte(7) / 255 : 1];
}

// `top` painted over an opaque color (source-over, as the browser does).
export function over(top: Rgba, bottom: Rgba): Rgba {
  if (bottom[3] !== 1) throw new Error("the color below must be opaque");
  const mix = (i: 0 | 1 | 2) => top[i] * top[3] + bottom[i] * (1 - top[3]);
  return [mix(0), mix(1), mix(2), 1];
}

// The CSS filter saturate(), from the Filter Effects specification.
export function saturate([r, g, b, a]: Rgba, s: number): Rgba {
  const clamp = (value: number) => Math.min(255, Math.max(0, value));
  return [
    clamp(
      (0.213 + 0.787 * s) * r +
        (0.715 - 0.715 * s) * g +
        (0.072 - 0.072 * s) * b,
    ),
    clamp(
      (0.213 - 0.213 * s) * r +
        (0.715 + 0.285 * s) * g +
        (0.072 - 0.072 * s) * b,
    ),
    clamp(
      (0.213 - 0.213 * s) * r +
        (0.715 - 0.715 * s) * g +
        (0.072 + 0.928 * s) * b,
    ),
    a,
  ];
}

// Relative luminance and contrast ratio, WCAG 2.2.
function luminance([r, g, b]: Rgba): number {
  const linear = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrast(text: Rgba, background: Rgba): number {
  if (text[3] !== 1 || background[3] !== 1)
    throw new Error("compose the transparent colors first");
  const [dark, light] = [luminance(text), luminance(background)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}
