import { Color, RGBA } from "./types";

export function parseColor(input: Color): RGBA {
  if (typeof input === "string") {
    const hex = input.replace("#", "").trim();
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      return [r, g, b, 1];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return [r, g, b, a];
    }
    throw new Error(`Invalid hex color: ${input}`);
  }

  const [r, g, b, a = 1] = input;
  // Auto-detect 0..255 byte tuples when any channel exceeds 1.0
  const is255 = r > 1 || g > 1 || b > 1 || a > 1;
  if (is255) {
    const alpha = input.length === 4 ? a / 255 : 1;
    return [r / 255, g / 255, b / 255, alpha];
  }
  return [r, g, b, a];
}
