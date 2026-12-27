import { Color as ColorClass, RGBA } from "./core/Color";
import { Color } from "./types";

/** Parses any color string (`#hex`, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hsv()`, `oklch()`, `oklab()`, `color-mix()`, named) or tuple into normalized `[r, g, b, a]`. */
export function parseColor(input: Color | ColorClass): RGBA {
  return ColorClass.toRGBA(input);
}
