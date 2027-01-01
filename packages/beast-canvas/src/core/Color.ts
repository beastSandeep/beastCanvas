import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { ThreadGenerator } from "../animation/Thread";
import { UniformValue } from "../types";
import { ColorLike, toVec4 } from "./vecLike";

/** Normalized internal 4-channel color tuple in `[0..1]`. */
export type RGBA = [number, number, number, number];

/** Maximum color stops uploaded per gradient shader uniform array. */
export const MAX_GRADIENT_STOPS = 8;

/** Supported interpolation color spaces for `Color.mix()` / `color-mix()`. */
export type ColorSpace = "srgb" | "hsl" | "oklch" | "oklab";

/** A single color stop along a gradient (`offset` in `[0..1]`). */
export interface GradientStop {
  offset: number;
  color: SolidColorInput;
}

/** Normalized stop stored inside a `Gradient`. */
export interface ResolvedGradientStop {
  offset: number;
  color: RGBA;
}

export type Vec2 = [number, number];

/** Curated palette suggestions surfaced in IDE autocomplete (any CSS color string is still accepted). */
export type SuggestedColor =
  | "#38bdf8"
  | "#7dd3fc"
  | "#818cf8"
  | "#a855f7"
  | "#c084fc"
  | "#f472b6"
  | "#f43f5e"
  | "#e91515"
  | "#f59e0b"
  | "#fde68a"
  | "#4ade80"
  | "#22d3ee"
  | "#e2e8f0"
  | "#f8fafc"
  | "#0f172a"
  | "#070b14"
  | "#ffffff"
  | "#000000";

/** Any solid color representation accepted by `Color` and shape props (built on `ColorLike` / `Vec4Like`). */
export type SolidColorInput = Color | ColorLike | SuggestedColor | (string & {});

/** Any solid color OR gradient accepted by shape `fill` / `stroke`. */
export type FillInput = SolidColorInput | Gradient;

// ---------------------------------------------------------------------------
// Complete CSS Level 4 Named Colors (148 standard names -> #rrggbb)
// ---------------------------------------------------------------------------
export const NAMED_COLORS: Readonly<Record<string, string>> = {
  aliceblue: "#f0f8ff",
  antiquewhite: "#faebd7",
  aqua: "#00ffff",
  aquamarine: "#7fffd4",
  azure: "#f0ffff",
  beige: "#f5f5dc",
  bisque: "#ffe4c4",
  black: "#000000",
  blanchedalmond: "#ffebcd",
  blue: "#0000ff",
  blueviolet: "#8a2be2",
  brown: "#a52a2a",
  burlywood: "#deb887",
  cadetblue: "#5f9ea0",
  chartreuse: "#7fff00",
  chocolate: "#d2691e",
  coral: "#ff7f50",
  cornflowerblue: "#6495ed",
  cornsilk: "#fff8dc",
  crimson: "#dc143c",
  cyan: "#00ffff",
  darkblue: "#00008b",
  darkcyan: "#008b8b",
  darkgoldenrod: "#b8860b",
  darkgray: "#a9a9a9",
  darkgreen: "#006400",
  darkgrey: "#a9a9a9",
  darkkhaki: "#bdb76b",
  darkmagenta: "#8b008b",
  darkolivegreen: "#556b2f",
  darkorange: "#ff8c00",
  darkorchid: "#9932cc",
  darkred: "#8b0000",
  darksalmon: "#e9967a",
  darkseagreen: "#8fbc8f",
  darkslateblue: "#483d8b",
  darkslategray: "#2f4f4f",
  darkslategrey: "#2f4f4f",
  darkturquoise: "#00ced1",
  darkviolet: "#9400d3",
  deeppink: "#ff1493",
  deepskyblue: "#00bfff",
  dimgray: "#696969",
  dimgrey: "#696969",
  dodgerblue: "#1e90ff",
  firebrick: "#b22222",
  floralwhite: "#fffaf0",
  forestgreen: "#228b22",
  fuchsia: "#ff00ff",
  gainsboro: "#dcdcdc",
  ghostwhite: "#f8f8ff",
  gold: "#ffd700",
  goldenrod: "#daa520",
  gray: "#808080",
  green: "#008000",
  greenyellow: "#adff2f",
  grey: "#808080",
  honeydew: "#f0fff0",
  hotpink: "#ff69b4",
  indianred: "#cd5c5c",
  indigo: "#4b0082",
  ivory: "#fffff0",
  khaki: "#f0e68c",
  lavender: "#e6e6fa",
  lavenderblush: "#fff0f5",
  lawngreen: "#7cfc00",
  lemonchiffon: "#fffacd",
  lightblue: "#add8e6",
  lightcoral: "#f08080",
  lightcyan: "#e0ffff",
  lightgoldenrodyellow: "#fafad2",
  lightgray: "#d3d3d3",
  lightgreen: "#90ee90",
  lightgrey: "#d3d3d3",
  lightpink: "#ffb6c1",
  lightsalmon: "#ffa07a",
  lightseagreen: "#20b2aa",
  lightskyblue: "#87cefa",
  lightslategray: "#778899",
  lightslategrey: "#778899",
  lightsteelblue: "#b0c4de",
  lightyellow: "#ffffe0",
  lime: "#00ff00",
  limegreen: "#32cd32",
  linen: "#faf0e6",
  magenta: "#ff00ff",
  maroon: "#800000",
  mediumaquamarine: "#66cdaa",
  mediumblue: "#0000cd",
  mediumorchid: "#ba55d3",
  mediumpurple: "#9370db",
  mediumseagreen: "#3cb371",
  mediumslateblue: "#7b68ee",
  mediumspringgreen: "#00fa9a",
  mediumturquoise: "#48d1cc",
  mediumvioletred: "#c71585",
  midnightblue: "#191970",
  mintcream: "#f5fffa",
  mistyrose: "#ffe4e1",
  moccasin: "#ffe4b5",
  navajowhite: "#ffdead",
  navy: "#000080",
  oldlace: "#fdf5e6",
  olive: "#808000",
  olivedrab: "#6b8e23",
  orange: "#ffa500",
  orangered: "#ff4500",
  orchid: "#da70d6",
  palegoldenrod: "#eee8aa",
  palegreen: "#98fb98",
  paleturquoise: "#afeeee",
  palevioletred: "#db7093",
  papayawhip: "#ffefd5",
  peachpuff: "#ffdab9",
  peru: "#cd853f",
  pink: "#ffc0cb",
  plum: "#dda0dd",
  powderblue: "#b0e0e6",
  purple: "#800080",
  rebeccapurple: "#663399",
  red: "#ff0000",
  rosybrown: "#bc8f8f",
  royalblue: "#4169e1",
  saddlebrown: "#8b4513",
  salmon: "#fa8072",
  sandybrown: "#f4a460",
  seagreen: "#2e8b57",
  seashell: "#fff5ee",
  sienna: "#a0522d",
  silver: "#c0c0c0",
  skyblue: "#87ceeb",
  slateblue: "#6a5acd",
  slategray: "#708090",
  slategrey: "#708090",
  snow: "#fffafa",
  springgreen: "#00ff7f",
  steelblue: "#4682b4",
  tan: "#d2b48c",
  teal: "#008080",
  thistle: "#d8bfd8",
  tomato: "#ff6347",
  turquoise: "#40e0d0",
  violet: "#ee82ee",
  wheat: "#f5deb3",
  white: "#ffffff",
  whitesmoke: "#f5f5f5",
  yellow: "#ffff00",
  yellowgreen: "#9acd32",
};

// ---------------------------------------------------------------------------
// Internal color-space conversion math (pure, zero-allocation friendly)
// ---------------------------------------------------------------------------

function normalizeHue(deg: number): number {
  const h = deg % 360;
  return h < 0 ? h + 360 : h;
}

function parseAngleDeg(token: string): number {
  const s = token.trim().toLowerCase();
  if (s.endsWith("turn")) return parseFloat(s) * 360;
  if (s.endsWith("rad")) return (parseFloat(s) * 180) / Math.PI;
  if (s.endsWith("grad")) return parseFloat(s) * 0.9;
  if (s.endsWith("deg")) return parseFloat(s);
  return parseFloat(s);
}

function parseUnitOrPercent(token: string, scale = 1): number {
  const s = token.trim();
  if (s.endsWith("%")) return (parseFloat(s) / 100) * scale;
  return parseFloat(s);
}

function parseAlphaToken(token: string | undefined): number {
  if (!token) return 1;
  const s = token.trim();
  if (s.endsWith("%")) return clamp01(parseFloat(s) / 100);
  return clamp01(parseFloat(s));
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

function parseFuncArgs(body: string): { channels: string[]; alpha?: string } {
  const slashIdx = body.indexOf("/");
  let main = body;
  let alpha: string | undefined;
  if (slashIdx !== -1) {
    main = body.slice(0, slashIdx).trim();
    alpha = body.slice(slashIdx + 1).trim();
  }
  if (main.includes(",")) {
    const parts = main
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 4 && alpha === undefined) {
      return { channels: parts.slice(0, 3), alpha: parts[3] };
    }
    return { channels: parts, alpha };
  }
  const parts = main.split(/\s+/).filter(Boolean);
  return { channels: parts, alpha };
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [normalizeHue(h), clamp01(s), clamp01(l)];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = normalizeHue(hDeg) / 360;
  const sat = clamp01(s);
  const lig = clamp01(l);
  if (sat === 0) return [lig, lig, lig];
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const hue2rgb = (t: number) => {
    let u = t;
    if (u < 0) u += 1;
    if (u > 1) u -= 1;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max;
  const s = max === 0 ? 0 : d / max;
  if (d === 0) return [0, 0, v];
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [normalizeHue(h), clamp01(s), clamp01(v)];
}

function hsvToRgb(hDeg: number, s: number, v: number): [number, number, number] {
  const h = normalizeHue(hDeg) / 60;
  const sat = clamp01(s);
  const val = clamp01(v);
  const i = Math.floor(h) % 6;
  const f = h - Math.floor(h);
  const p = val * (1 - sat);
  const q = val * (1 - f * sat);
  const t = val * (1 - (1 - f) * sat);
  switch (i) {
    case 0:
      return [val, t, p];
    case 1:
      return [q, val, p];
    case 2:
      return [p, val, t];
    case 3:
      return [p, q, val];
    case 4:
      return [t, p, val];
    default:
      return [val, p, q];
  }
}

// Björn Ottosson OKLab <-> linear sRGB
function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const [L, a, bb] = rgbToOklab(r, g, b);
  const C = Math.hypot(a, bb);
  const H = C < 1e-6 ? 0 : normalizeHue((Math.atan2(bb, a) * 180) / Math.PI);
  return [L, C, H];
}

function oklchToRgb(L: number, C: number, Hdeg: number): [number, number, number] {
  const rad = (Hdeg * Math.PI) / 180;
  return oklabToRgb(L, C * Math.cos(rad), C * Math.sin(rad));
}

function lerpHue(h1: number, h2: number, t: number): number {
  let d = ((h2 - h1 + 540) % 360) - 180;
  if (Math.abs(d) > 180) d -= Math.sign(d) * 360;
  return normalizeHue(h1 + d * t);
}

/** Parses any CSS color string (hex, rgb/rgba, hsl/hsla, hsv/hsva, oklch, oklab, color-mix, named). */
function parseColorString(raw: string): RGBA {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();

  if (lower === "transparent") return [0, 0, 0, 0];

  // Named CSS colors
  const named = NAMED_COLORS[lower];
  if (named) return parseColorString(named);

  // Hex (#rgb, #rgba, #rrggbb, #rrggbbaa)
  if (lower.startsWith("#")) {
    const hex = lower.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      return [r, g, b, a];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return [r, g, b, a];
    }
    throw new Error(`Invalid hex color: ${raw}`);
  }

  // Functional syntax: name(...)
  const fnMatch = trimmed.match(/^([a-z-]+)\(([\s\S]*)\)$/i);
  if (!fnMatch) {
    throw new Error(`Invalid color string: ${raw}`);
  }
  const fn = fnMatch[1].toLowerCase();
  const body = fnMatch[2].trim();

  if (fn === "rgb" || fn === "rgba") {
    const { channels, alpha } = parseFuncArgs(body);
    if (channels.length !== 3) throw new Error(`Invalid ${fn}() color: ${raw}`);
    const ch = (tok: string) =>
      tok.endsWith("%") ? clamp01(parseFloat(tok) / 100) : clamp01(parseFloat(tok) / 255);
    return [ch(channels[0]), ch(channels[1]), ch(channels[2]), parseAlphaToken(alpha)];
  }

  if (fn === "hsl" || fn === "hsla") {
    const { channels, alpha } = parseFuncArgs(body);
    if (channels.length !== 3) throw new Error(`Invalid ${fn}() color: ${raw}`);
    const h = parseAngleDeg(channels[0]);
    const s = parseUnitOrPercent(channels[1], 1);
    const l = parseUnitOrPercent(channels[2], 1);
    const [r, g, b] = hslToRgb(h, s, l);
    return [r, g, b, parseAlphaToken(alpha)];
  }

  if (fn === "hsv" || fn === "hsva") {
    const { channels, alpha } = parseFuncArgs(body);
    if (channels.length !== 3) throw new Error(`Invalid ${fn}() color: ${raw}`);
    const h = parseAngleDeg(channels[0]);
    const s = parseUnitOrPercent(channels[1], 1);
    const v = parseUnitOrPercent(channels[2], 1);
    const [r, g, b] = hsvToRgb(h, s, v);
    return [r, g, b, parseAlphaToken(alpha)];
  }

  if (fn === "oklch") {
    const { channels, alpha } = parseFuncArgs(body);
    if (channels.length !== 3) throw new Error(`Invalid oklch() color: ${raw}`);
    const L = parseUnitOrPercent(channels[0], 1);
    const C = parseUnitOrPercent(channels[1], 0.4);
    const H = parseAngleDeg(channels[2]);
    const [r, g, b] = oklchToRgb(L, C, H);
    return [r, g, b, parseAlphaToken(alpha)];
  }

  if (fn === "oklab") {
    const { channels, alpha } = parseFuncArgs(body);
    if (channels.length !== 3) throw new Error(`Invalid oklab() color: ${raw}`);
    const L = parseUnitOrPercent(channels[0], 1);
    const a = parseUnitOrPercent(channels[1], 0.4);
    const bb = parseUnitOrPercent(channels[2], 0.4);
    const [r, g, b] = oklabToRgb(L, a, bb);
    return [r, g, b, parseAlphaToken(alpha)];
  }

  if (fn === "color-mix") {
    const parts = splitTopLevelCommas(body);
    if (parts.length !== 3) throw new Error(`Invalid color-mix() expression: ${raw}`);
    const spaceMatch = parts[0].toLowerCase().match(/^in\s+([a-z0-9-]+)/);
    const rawSpace = spaceMatch?.[1] ?? "srgb";
    const space: ColorSpace =
      rawSpace === "oklch" || rawSpace === "oklab" || rawSpace === "hsl" ? rawSpace : "srgb";

    const parseMixStop = (stop: string): { color: RGBA; pct?: number } => {
      const m = stop.match(/^(.*?)(?:\s+([\d.]+)%)?$/);
      const colStr = (m?.[1] ?? stop).trim();
      const pct = m?.[2] !== undefined ? clamp01(parseFloat(m[2]) / 100) : undefined;
      return { color: parseColorString(colStr), pct };
    };

    const s1 = parseMixStop(parts[1]);
    const s2 = parseMixStop(parts[2]);
    let w1 = s1.pct;
    let w2 = s2.pct;
    if (w1 === undefined && w2 === undefined) {
      w1 = 0.5;
      w2 = 0.5;
    } else if (w1 === undefined) {
      w1 = 1 - (w2 ?? 0.5);
    } else if (w2 === undefined) {
      w2 = 1 - w1;
    }
    const sum = (w1 ?? 0.5) + (w2 ?? 0.5);
    const t = sum <= 1e-6 ? 0.5 : (w2 ?? 0.5) / sum;
    return Color.mix(s1.color, s2.color, t, space).toRGBA();
  }

  throw new Error(`Unsupported color format: ${raw}`);
}

/** Normalizes a numeric RGB/RGBA tuple (`0..1` floats or `0..255` bytes) into `[0..1]` RGBA. */
function normalizeTuple(r: number, g: number, b: number, a?: number): RGBA {
  const is255 = r > 1 || g > 1 || b > 1 || (a !== undefined && a > 1);
  if (is255) {
    const alpha = a === undefined ? 1 : a > 1 ? clamp01(a / 255) : clamp01(a);
    return [clamp01(r / 255), clamp01(g / 255), clamp01(b / 255), alpha];
  }
  return [clamp01(r), clamp01(g), clamp01(b), a === undefined ? 1 : clamp01(a)];
}

// ---------------------------------------------------------------------------
// Gradients (preserved 100% backwards-compatible)
// ---------------------------------------------------------------------------

/**
 * Base class for GPU-evaluated gradients.
 * Packs up to `MAX_GRADIENT_STOPS` (8) stops into uniform arrays so no textures are needed.
 */
export abstract class Gradient {
  abstract readonly type: "linear" | "radial";
  readonly stops: ResolvedGradientStop[];

  constructor(stops: GradientStop[]) {
    if (stops.length === 0) {
      throw new Error("Gradient requires at least 1 color stop");
    }
    this.stops = stops
      .slice(0, MAX_GRADIENT_STOPS)
      .map((s) => ({
        offset: clamp01(s.offset),
        color: Color.toRGBA(s.color),
      }))
      .sort((a, b) => a.offset - b.offset);
  }

  /** True if any stop has alpha `< 1`. */
  hasTransparency(): boolean {
    return this.stops.some((s) => s.color[3] < 1);
  }

  /** Packs stops into flat typed arrays matching the per-shape GLSL gradient uniforms. */
  toUniforms(): Record<string, UniformValue> {
    const colors = new Float32Array(MAX_GRADIENT_STOPS * 4);
    const offsets = new Float32Array(MAX_GRADIENT_STOPS);

    for (let i = 0; i < this.stops.length; i++) {
      const { color, offset } = this.stops[i];
      colors[i * 4] = color[0];
      colors[i * 4 + 1] = color[1];
      colors[i * 4 + 2] = color[2];
      colors[i * 4 + 3] = color[3];
      offsets[i] = offset;
    }

    return {
      uGradStopCount: this.stops.length,
      uGradColors: colors,
      uGradOffsets: offsets,
    };
  }

  /** Samples this gradient at normalized position `t` in `[0, 1]`. */
  sampleAt(t: number, space: ColorSpace = "oklch"): Color {
    const tc = clamp01(t);
    const stops = this.stops;
    if (stops.length === 1 || tc <= stops[0].offset) return Color.rgba(...stops[0].color);
    const last = stops[stops.length - 1];
    if (tc >= last.offset) return Color.rgba(...last.color);
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (tc >= a.offset && tc <= b.offset) {
        const span = Math.max(1e-6, b.offset - a.offset);
        return Color.mix(a.color, b.color, (tc - a.offset) / span, space);
      }
    }
    return Color.rgba(...last.color);
  }

  /**
   * Smoothly interpolates between two gradients (matching or mismatched stop counts),
   * interpolating stop offsets, stop colors, and linear/radial geometry.
   */
  static lerp(a: Gradient, b: Gradient, t: number, space: ColorSpace = "oklch"): Gradient {
    const k = clamp01(t);
    const count = Math.min(MAX_GRADIENT_STOPS, Math.max(a.stops.length, b.stops.length));
    const stops: GradientStop[] = [];
    for (let i = 0; i < count; i++) {
      const u = count <= 1 ? 0 : i / (count - 1);
      const sa =
        a.stops.length === count ? a.stops[i] : { offset: u, color: a.sampleAt(u, space).toRGBA() };
      const sb =
        b.stops.length === count ? b.stops[i] : { offset: u, color: b.sampleAt(u, space).toRGBA() };
      stops.push({
        offset: lerp(sa.offset, sb.offset, k),
        color: Color.mix(sa.color, sb.color, k, space),
      });
    }

    if (a instanceof RadialGradient && b instanceof RadialGradient) {
      return new RadialGradient({
        center: [lerp(a.center[0], b.center[0], k), lerp(a.center[1], b.center[1], k)],
        radius: lerp(a.radius, b.radius, k),
        stops,
      });
    }

    if (a instanceof LinearGradient && b instanceof LinearGradient) {
      return new LinearGradient({
        from: [lerp(a.from[0], b.from[0], k), lerp(a.from[1], b.from[1], k)],
        to: [lerp(a.to[0], b.to[0], k), lerp(a.to[1], b.to[1], k)],
        stops,
      });
    }

    // Cross-type fallback: switch geometry halfway while smoothly blending stops
    return k < 0.5
      ? a instanceof RadialGradient
        ? new RadialGradient({ center: a.center, radius: a.radius, stops })
        : new LinearGradient({
            from: (a as LinearGradient).from,
            to: (a as LinearGradient).to,
            stops,
          })
      : b instanceof RadialGradient
        ? new RadialGradient({ center: b.center, radius: b.radius, stops })
        : new LinearGradient({
            from: (b as LinearGradient).from,
            to: (b as LinearGradient).to,
            stops,
          });
  }
}

export interface LinearGradientOptions {
  /** Start point in normalized shape space `[-0.5 .. 0.5]` (ignored when `angle` is set). */
  from?: Vec2;
  /** End point in normalized shape space `[-0.5 .. 0.5]` (ignored when `angle` is set). */
  to?: Vec2;
  /** Gradient direction in degrees (`0` = left-to-right, `90` = bottom-to-top). */
  angle?: number;
  stops: GradientStop[];
}

/** Linear gradient evaluated in normalized `[-0.5 .. 0.5]` shape space. */
export class LinearGradient extends Gradient {
  readonly type = "linear" as const;
  readonly from: Vec2;
  readonly to: Vec2;

  /**
   * Creates a new `LinearGradient`.
   *
   * **Options**
   * - `from?`: Start point in normalized shape space `[-0.5 .. 0.5]` (ignored when `angle` is set).
   * - `to?`: End point in normalized shape space `[-0.5 .. 0.5]` (ignored when `angle` is set).
   * - `angle?`: Gradient direction in degrees (`0` = left-to-right, `90` = bottom-to-top).
   * - `stops`
   */
  constructor(options: LinearGradientOptions) {
    super(options.stops);
    if (options.angle !== undefined) {
      const rad = (options.angle * Math.PI) / 180;
      const dx = Math.cos(rad) * 0.5;
      const dy = Math.sin(rad) * 0.5;
      this.from = [-dx, -dy];
      this.to = [dx, dy];
    } else {
      this.from = options.from ?? [-0.5, 0];
      this.to = options.to ?? [0.5, 0];
    }
  }

  override toUniforms(): Record<string, UniformValue> {
    return {
      ...super.toUniforms(),
      uGradType: 1,
      uGradFrom: this.from,
      uGradTo: this.to,
      uGradRadius: 0.5,
    };
  }
}

export interface RadialGradientOptions {
  /** Center in normalized shape space `[-0.5 .. 0.5]`. */
  center?: Vec2;
  /** Radius in normalized shape space (`0.5` reaches the shape edge). */
  radius?: number;
  stops: GradientStop[];
}

/** Radial gradient expanding from `center` out to `radius`. */
export class RadialGradient extends Gradient {
  readonly type = "radial" as const;
  readonly center: Vec2;
  readonly radius: number;

  /**
   * Creates a new `RadialGradient`.
   *
   * **Options**
   * - `center?`: Center in normalized shape space `[-0.5 .. 0.5]`.
   * - `radius?`: Radius in normalized shape space (`0.5` reaches the shape edge).
   * - `stops`
   */
  constructor(options: RadialGradientOptions) {
    super(options.stops);
    this.center = options.center ?? [0, 0];
    this.radius = options.radius ?? 0.5;
  }

  override toUniforms(): Record<string, UniformValue> {
    return {
      ...super.toUniforms(),
      uGradType: 2,
      uGradFrom: this.center,
      uGradTo: this.center,
      uGradRadius: this.radius,
    };
  }
}

// ---------------------------------------------------------------------------
// Unified Color class
// ---------------------------------------------------------------------------

/**
 * Unified `Color` class supporting every modern CSS color format, color-space conversion,
 * `color-mix()`, CSS named colors, immutable manipulation methods, and GPU gradient factories.
 *
 * ```ts
 * new Color("#38bdf8")
 * new Color(255, 100, 50)            // auto-detects 0..255 or 0..1
 * new Color(255, 100, 50, 0.8)
 * new Color("hsl(210 80% 55% / 90%)")
 * new Color("hsv(210, 75%, 95%)")
 * new Color("oklch(0.72 0.16 240)")
 * new Color("color-mix(in oklch, crimson 40%, skyblue)")
 * new Color("rebeccapurple")
 * ```
 */
export class Color {
  static readonly NAMED_COLORS = NAMED_COLORS;

  readonly rgba: RGBA;

  constructor(input: SolidColorInput);
  constructor(r: number, g: number, b: number, a?: number);
  constructor(inputOrR: SolidColorInput | number, g?: number, b?: number, a?: number) {
    if (typeof inputOrR === "number") {
      this.rgba = normalizeTuple(inputOrR, g ?? inputOrR, b ?? inputOrR, a);
    } else {
      this.rgba = Color.toRGBA(inputOrR);
    }
  }

  // Internal normalized 0..1 channels
  get r(): number {
    return this.rgba[0];
  }
  get g(): number {
    return this.rgba[1];
  }
  get b(): number {
    return this.rgba[2];
  }
  get a(): number {
    return this.rgba[3];
  }

  // -------------------------------------------------------------------------
  // Output / interpretation helpers
  // -------------------------------------------------------------------------

  /** Returns a normalized `[r, g, b, a]` tuple in `0..1`. */
  toRGBA(): RGBA {
    return [this.r, this.g, this.b, this.a];
  }

  /** Returns `[r, g, b, a]` with RGB in `0..255` and alpha in `0..1`. */
  toRGB255(): RGBA {
    return [Math.round(this.r * 255), Math.round(this.g * 255), Math.round(this.b * 255), this.a];
  }

  /** Returns `#rrggbb` (or `#rrggbbaa` when `includeAlpha` is `true` or alpha `< 1`). */
  toHex(includeAlpha = this.a < 1): string {
    const h = (v: number) =>
      Math.round(clamp01(v) * 255)
        .toString(16)
        .padStart(2, "0");
    return `#${h(this.r)}${h(this.g)}${h(this.b)}${includeAlpha ? h(this.a) : ""}`;
  }

  /** Returns a CSS `rgb(...)` or `rgba(...)` string. */
  toRGBString(): string {
    const [r, g, b, a] = this.toRGB255();
    return a < 1 ? `rgba(${r}, ${g}, ${b}, ${+a.toFixed(4)})` : `rgb(${r}, ${g}, ${b})`;
  }

  /** Alias for `toRGBString()`. */
  toCSS(): string {
    return this.toRGBString();
  }

  /** Converts to `[h, s, l, a]` (`h` in `0..360`, `s/l/a` in `0..1`). */
  toHSL(): [number, number, number, number] {
    const [h, s, l] = rgbToHsl(this.r, this.g, this.b);
    return [h, s, l, this.a];
  }

  /** Converts to `[h, s, v, a]` (`h` in `0..360`, `s/v/a` in `0..1`). */
  toHSV(): [number, number, number, number] {
    const [h, s, v] = rgbToHsv(this.r, this.g, this.b);
    return [h, s, v, this.a];
  }

  /** Converts to OKLab `[L, a, b, alpha]`. */
  toOKLAB(): [number, number, number, number] {
    const [L, a, b] = rgbToOklab(this.r, this.g, this.b);
    return [L, a, b, this.a];
  }

  /** Converts to OKLCH `[L, C, H, alpha]` (`H` in `0..360`). */
  toOKLCH(): [number, number, number, number] {
    const [L, C, H] = rgbToOklch(this.r, this.g, this.b);
    return [L, C, H, this.a];
  }

  /** WCAG 2.1 relative luminance (`0` = black, `1` = white). */
  luminance(): number {
    return (
      0.2126 * srgbToLinear(this.r) + 0.7152 * srgbToLinear(this.g) + 0.0722 * srgbToLinear(this.b)
    );
  }

  /** WCAG 2.1 contrast ratio against another color (`1..21`). */
  contrastRatio(other: SolidColorInput): number {
    const l1 = this.luminance();
    const l2 = Color.solid(other).luminance();
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  /** Returns a copy of this color. */
  clone(): Color {
    return new Color(this.r, this.g, this.b, this.a);
  }

  /** True if two colors match within `eps` per channel. */
  equals(other: SolidColorInput, eps = 1e-4): boolean {
    const b = Color.toRGBA(other);
    return (
      Math.abs(this.r - b[0]) <= eps &&
      Math.abs(this.g - b[1]) <= eps &&
      Math.abs(this.b - b[2]) <= eps &&
      Math.abs(this.a - b[3]) <= eps
    );
  }

  toString(): string {
    return this.toRGBString();
  }

  // -------------------------------------------------------------------------
  // Adjustments: immutable when `duration` is omitted, live in-place tween when provided
  // -------------------------------------------------------------------------

  private _applyOrTween(
    compute: (k: number) => Color,
    duration?: number,
    ease?: EasingFn,
  ): Color | ThreadGenerator {
    if (duration === undefined) return compute(1);
    const dur = Math.max(1e-6, duration);
    const fn = ease ?? Easing.easeInOutCubic;
    return (function* (self: Color): ThreadGenerator {
      let elapsed = 0;
      while (elapsed < dur) {
        const next = compute(fn(clamp01(elapsed / dur)));
        self.rgba[0] = next.r;
        self.rgba[1] = next.g;
        self.rgba[2] = next.b;
        self.rgba[3] = next.a;
        elapsed += yield;
      }
      const end = compute(1);
      self.rgba[0] = end.r;
      self.rgba[1] = end.g;
      self.rgba[2] = end.b;
      self.rgba[3] = end.a;
    })(this);
  }

  /** Sets alpha `[0..1]` (returns a new `Color`, or tweens in place when `duration` is passed). */
  withAlpha(alpha: number): Color;
  withAlpha(alpha: number, duration: number, ease?: EasingFn): ThreadGenerator;
  withAlpha(alpha: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const start = this.clone();
    const target = clamp01(alpha);
    return this._applyOrTween(
      (k) => new Color(start.r, start.g, start.b, lerp(start.a, target, k)),
      duration,
      ease,
    );
  }

  /** Shifts HSL saturation by `amount` (returns a new `Color`, or tweens in place when `duration` is passed). */
  saturate(amount: number): Color;
  saturate(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;
  saturate(amount: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const [h0, s0, l0] = rgbToHsl(this.r, this.g, this.b);
    const a0 = this.a;
    return this._applyOrTween(
      (k) => Color.hsl(h0, clamp01(s0 + amount * k), l0, a0),
      duration,
      ease,
    );
  }

  /** Lowers HSL saturation by `amount` (returns a new `Color`, or tweens in place when `duration` is passed). */
  desaturate(amount: number): Color;
  desaturate(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;
  desaturate(amount: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    return duration === undefined ? this.saturate(-amount) : this.saturate(-amount, duration, ease);
  }

  /** Increases HSL lightness by `amount` (returns a new `Color`, or tweens in place when `duration` is passed). */
  lighten(amount: number): Color;
  lighten(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;
  lighten(amount: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const [h0, s0, l0] = rgbToHsl(this.r, this.g, this.b);
    const a0 = this.a;
    return this._applyOrTween(
      (k) => Color.hsl(h0, s0, clamp01(l0 + amount * k), a0),
      duration,
      ease,
    );
  }

  /** Decreases HSL lightness by `amount` (returns a new `Color`, or tweens in place when `duration` is passed). */
  darken(amount: number): Color;
  darken(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;
  darken(amount: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    return duration === undefined ? this.lighten(-amount) : this.lighten(-amount, duration, ease);
  }

  /**
   * Rotates HSL hue by `degrees`:
   * - `color.hueRotate(30)` returns a new rotated `Color` (immutable, chainable).
   * - `yield* color.hueRotate(360, 2, Easing.easeInOutCubic)` smoothly rotates this `Color` in place.
   */
  hueRotate(degrees: number): Color;
  hueRotate(degrees: number, duration: number, ease?: EasingFn): ThreadGenerator;
  hueRotate(degrees: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const [h0, s0, l0] = rgbToHsl(this.r, this.g, this.b);
    const a0 = this.a;
    return this._applyOrTween(
      (k) => Color.hsl(normalizeHue(h0 + degrees * k), s0, l0, a0),
      duration,
      ease,
    );
  }

  /** Sets HSL hue directly to `degrees` (`0..360`) (returns a new `Color`, or tweens in place when `duration` is passed). */
  hue(degrees: number): Color;
  hue(degrees: number, duration: number, ease?: EasingFn): ThreadGenerator;
  hue(degrees: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const [h0, s0, l0] = rgbToHsl(this.r, this.g, this.b);
    const a0 = this.a;
    const target = normalizeHue(degrees);
    return this._applyOrTween((k) => Color.hsl(lerp(h0, target, k), s0, l0, a0), duration, ease);
  }

  /** Scales RGB contrast around mid-gray (`1` = unchanged) (returns a new `Color`, or tweens in place when `duration` is passed). */
  contrast(factor: number): Color;
  contrast(factor: number, duration: number, ease?: EasingFn): ThreadGenerator;
  contrast(factor: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const start = this.clone();
    const target = new Color(
      clamp01((start.r - 0.5) * factor + 0.5),
      clamp01((start.g - 0.5) * factor + 0.5),
      clamp01((start.b - 0.5) * factor + 0.5),
      start.a,
    );
    return this._applyOrTween((k) => Color.mix(start, target, k, "srgb"), duration, ease);
  }

  /** Scales RGB brightness (`1` = unchanged) (returns a new `Color`, or tweens in place when `duration` is passed). */
  brightness(factor: number): Color;
  brightness(factor: number, duration: number, ease?: EasingFn): ThreadGenerator;
  brightness(factor: number, duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const start = this.clone();
    const target = new Color(
      clamp01(start.r * factor),
      clamp01(start.g * factor),
      clamp01(start.b * factor),
      start.a,
    );
    return this._applyOrTween((k) => Color.mix(start, target, k, "srgb"), duration, ease);
  }

  /** Converts to grayscale using perceptual luminance weights (returns a new `Color`, or tweens in place when `duration` is passed). */
  grayscale(): Color;
  grayscale(duration: number, ease?: EasingFn): ThreadGenerator;
  grayscale(duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const start = this.clone();
    const y = 0.2126 * start.r + 0.7152 * start.g + 0.0722 * start.b;
    const target = new Color(y, y, y, start.a);
    return this._applyOrTween((k) => Color.mix(start, target, k, "srgb"), duration, ease);
  }

  /** Returns the RGB inverse (returns a new `Color`, or tweens in place when `duration` is passed). */
  invert(): Color;
  invert(duration: number, ease?: EasingFn): ThreadGenerator;
  invert(duration?: number, ease?: EasingFn): Color | ThreadGenerator {
    const start = this.clone();
    const target = new Color(1 - start.r, 1 - start.g, 1 - start.b, start.a);
    return this._applyOrTween((k) => Color.mix(start, target, k, "srgb"), duration, ease);
  }

  /** Mixes this color with `other` (`t` in `[0, 1]`, defaults to `srgb`, or tweens in place when `duration` is passed). */
  mix(other: SolidColorInput, t?: number, space?: ColorSpace): Color;
  mix(
    other: SolidColorInput,
    t: number,
    duration: number,
    ease?: EasingFn,
    space?: ColorSpace,
  ): ThreadGenerator;
  mix(
    other: SolidColorInput,
    t = 0.5,
    durationOrSpace?: number | ColorSpace,
    ease?: EasingFn,
    space?: ColorSpace,
  ): Color | ThreadGenerator {
    const start = this.clone();
    if (typeof durationOrSpace === "number") {
      const sp = space ?? "srgb";
      return this._applyOrTween((k) => Color.mix(start, other, t * k, sp), durationOrSpace, ease);
    }
    return Color.mix(start, other, t, durationOrSpace ?? "srgb");
  }

  /** Tweens from this color to `target`, invoking `onUpdate(color)` each frame. */
  *tweenTo(
    target: SolidColorInput,
    duration: number,
    onUpdate: (color: Color) => void,
    ease: EasingFn = Easing.easeInOutCubic,
    space: ColorSpace = "srgb",
  ): ThreadGenerator {
    yield* Color.tween(this, target, duration, onUpdate, ease, space);
  }

  // -------------------------------------------------------------------------
  // Static factories & utilities
  // -------------------------------------------------------------------------

  /** Creates a solid `Color` from any `SolidColorInput`. */
  static solid(input: SolidColorInput): Color {
    return input instanceof Color ? input.clone() : new Color(input);
  }

  /** Creates a solid `Color` from a hex string (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`). */
  static hex(value: string): Color {
    return new Color(value);
  }

  /** Looks up a standard CSS named color (e.g. `"cornflowerblue"`). */
  static named(name: string): Color {
    const hex = NAMED_COLORS[name.trim().toLowerCase()];
    if (!hex) throw new Error(`Unknown named color: ${name}`);
    return new Color(hex);
  }

  /** Creates a solid `Color` from RGB channels (`0..1` or `0..255`). */
  static rgb(r: number, g: number, b: number): Color {
    return new Color(r, g, b, r > 1 || g > 1 || b > 1 ? 255 : 1);
  }

  /** Creates a solid `Color` from RGBA channels (`0..1` or `0..255`). */
  static rgba(r: number, g: number, b: number, a: number): Color {
    return new Color(r, g, b, a);
  }

  /** Creates a solid `Color` from HSL (`h` in `0..360`, `s/l` in `0..1` or `0..100`). */
  static hsl(h: number, s: number, l: number, a = 1): Color {
    const sn = s > 1 ? s / 100 : s;
    const ln = l > 1 ? l / 100 : l;
    const [r, g, b] = hslToRgb(h, sn, ln);
    return new Color(r, g, b, a > 1 ? a / 100 : a);
  }

  /** Creates a solid `Color` from HSV (`h` in `0..360`, `s/v` in `0..1` or `0..100`). */
  static hsv(h: number, s: number, v: number, a = 1): Color {
    const sn = s > 1 ? s / 100 : s;
    const vn = v > 1 ? v / 100 : v;
    const [r, g, b] = hsvToRgb(h, sn, vn);
    return new Color(r, g, b, a > 1 ? a / 100 : a);
  }

  /** Creates a solid `Color` from OKLab (`L` in `0..1`, `a/b` typically `-0.4..0.4`). */
  static oklab(L: number, a: number, b: number, alpha = 1): Color {
    const [r, g, bb] = oklabToRgb(L, a, b);
    return new Color(r, g, bb, clamp01(alpha));
  }

  /** Creates a solid `Color` from OKLCH (`L` in `0..1`, `C >= 0`, `H` in `0..360`). */
  static oklch(L: number, C: number, H: number, alpha = 1): Color {
    const [r, g, b] = oklchToRgb(L, C, H);
    return new Color(r, g, b, clamp01(alpha));
  }

  /** Creates a `LinearGradient` fill. */
  static linear(options: LinearGradientOptions): LinearGradient {
    return new LinearGradient(options);
  }

  /** Creates a `RadialGradient` fill. */
  static radial(options: RadialGradientOptions): RadialGradient {
    return new RadialGradient(options);
  }

  /** Resolves any `SolidColorInput` (`Color`, string, or `Vec4Like`) to a normalized `[r, g, b, a]` tuple in `0..1`. */
  static toRGBA(input: SolidColorInput): RGBA {
    if (input instanceof Color) {
      return [input.r, input.g, input.b, input.a];
    }
    if (typeof input === "string") {
      return parseColorString(input);
    }
    const [r, g, b, a] = toVec4(input, [0, 0, 0, 1]);
    return normalizeTuple(r, g, b, a);
  }

  /** Mixes two colors in `srgb`, `hsl`, `oklch`, or `oklab` space (`t` clamped to `[0, 1]`). */
  static mix(
    from: SolidColorInput,
    to: SolidColorInput,
    t = 0.5,
    space: ColorSpace = "srgb",
  ): Color {
    const k = clamp01(t);
    const a = Color.toRGBA(from);
    const b = Color.toRGBA(to);
    const alpha = lerp(a[3], b[3], k);

    if (space === "hsl") {
      const [h1, s1, l1] = rgbToHsl(a[0], a[1], a[2]);
      const [h2, s2, l2] = rgbToHsl(b[0], b[1], b[2]);
      const [r, g, bl] = hslToRgb(lerpHue(h1, h2, k), lerp(s1, s2, k), lerp(l1, l2, k));
      return new Color(r, g, bl, alpha);
    }
    if (space === "oklab") {
      const [l1, a1, b1] = rgbToOklab(a[0], a[1], a[2]);
      const [l2, a2, b2] = rgbToOklab(b[0], b[1], b[2]);
      const [r, g, bl] = oklabToRgb(lerp(l1, l2, k), lerp(a1, a2, k), lerp(b1, b2, k));
      return new Color(r, g, bl, alpha);
    }
    if (space === "oklch") {
      const [l1, c1, h1] = rgbToOklch(a[0], a[1], a[2]);
      const [l2, c2, h2] = rgbToOklch(b[0], b[1], b[2]);
      const [r, g, bl] = oklchToRgb(lerp(l1, l2, k), lerp(c1, c2, k), lerpHue(h1, h2, k));
      return new Color(r, g, bl, alpha);
    }

    return new Color(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k), alpha);
  }

  /** Smoothly interpolates between two solid colors (`t` clamped to `[0, 1]`). */
  static lerp(
    from: SolidColorInput,
    to: SolidColorInput,
    t: number,
    space: ColorSpace = "srgb",
  ): Color {
    return Color.mix(from, to, t, space);
  }

  /** Alias for `Color.solid()` — accepts any `SolidColorInput`. */
  static from(input: SolidColorInput): Color {
    return Color.solid(input);
  }

  /**
   * Smoothly interpolates between ANY two `FillInput` values:
   * solid ↔ solid, gradient ↔ gradient, or solid ↔ gradient (promoting the solid color).
   */
  static lerpFill(
    from: FillInput,
    to: FillInput,
    t: number,
    space: ColorSpace = "oklch",
  ): FillInput {
    const fromIsGrad = from instanceof Gradient;
    const toIsGrad = to instanceof Gradient;
    if (!fromIsGrad && !toIsGrad) {
      return Color.mix(from, to, t, space);
    }
    if (fromIsGrad && toIsGrad) {
      return Gradient.lerp(from, to, t, space);
    }
    const gradTemplate = fromIsGrad ? from : (to as Gradient);
    const solidColor = fromIsGrad ? (to as SolidColorInput) : (from as SolidColorInput);
    const flatStops: GradientStop[] = gradTemplate.stops.map((s) => ({
      offset: s.offset,
      color: solidColor,
    }));
    const promoted =
      gradTemplate instanceof RadialGradient
        ? new RadialGradient({
            center: gradTemplate.center,
            radius: gradTemplate.radius,
            stops: flatStops,
          })
        : new LinearGradient({
            from: (gradTemplate as LinearGradient).from,
            to: (gradTemplate as LinearGradient).to,
            stops: flatStops,
          });
    return fromIsGrad
      ? Gradient.lerp(from, promoted, t, space)
      : Gradient.lerp(promoted, to as Gradient, t, space);
  }

  /** Generator helper that smoothly tweens between any two colors and calls `onUpdate(color)`. */
  static *tween(
    from: SolidColorInput,
    to: SolidColorInput,
    duration: number,
    onUpdate: (color: Color) => void,
    ease: EasingFn = Easing.easeInOutCubic,
    space: ColorSpace = "srgb",
  ): ThreadGenerator {
    const dur = Math.max(1e-6, duration);
    let elapsed = 0;
    while (elapsed < dur) {
      const k = ease(clamp01(elapsed / dur));
      onUpdate(Color.mix(from, to, k, space));
      elapsed += yield;
    }
    onUpdate(Color.solid(to));
  }

  /** Converts a `FillInput` (solid or gradient) into shader uniforms for any shape. */
  static toFillUniforms(fill: FillInput): Record<string, UniformValue> {
    if (fill instanceof Gradient) {
      return fill.toUniforms();
    }
    return {
      uGradType: 0,
      uFill: Color.toRGBA(fill),
    };
  }

  /** True if a `FillInput` has any alpha `< 1`. */
  static hasAlpha(fill: FillInput): boolean {
    if (fill instanceof Gradient) {
      return fill.hasTransparency();
    }
    return Color.toRGBA(fill)[3] < 1;
  }
}

// ---------------------------------------------------------------------------
// Callable / tweenable ColorSignal (r, g, b, a, hue, saturate, contrast, etc.)
// ---------------------------------------------------------------------------

export interface ColorTweenMethods {
  /** Read/set/tween red channel (`0..1`). */
  r(): number;
  r(value: number): void;
  r(value: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Read/set/tween green channel (`0..1`). */
  g(): number;
  g(value: number): void;
  g(value: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Read/set/tween blue channel (`0..1`). */
  b(): number;
  b(value: number): void;
  b(value: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Read/set/tween alpha channel (`0..1`). */
  a(): number;
  a(value: number): void;
  a(value: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Read/set/tween HSL hue (`0..360`). */
  hue(): number;
  hue(degrees: number): void;
  hue(degrees: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Shift saturation by `amount` immediately or smoothly over `duration` seconds. */
  saturate(amount: number): Color;
  saturate(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Decrease saturation by `amount` immediately or smoothly over `duration` seconds. */
  desaturate(amount: number): Color;
  desaturate(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Lighten by `amount` immediately or smoothly over `duration` seconds. */
  lighten(amount: number): Color;
  lighten(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Darken by `amount` immediately or smoothly over `duration` seconds. */
  darken(amount: number): Color;
  darken(amount: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Adjust contrast around mid-gray (`1` = unchanged) immediately or over `duration` seconds. */
  contrast(factor: number): Color;
  contrast(factor: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Adjust brightness (`1` = unchanged) immediately or over `duration` seconds. */
  brightness(factor: number): Color;
  brightness(factor: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Rotate hue by `degrees` immediately or smoothly over `duration` seconds. */
  hueRotate(degrees: number): Color;
  hueRotate(degrees: number, duration: number, ease?: EasingFn): ThreadGenerator;

  /** Mix toward `other` by `t` immediately or smoothly over `duration` seconds. */
  mix(other: SolidColorInput, t?: number, space?: ColorSpace): Color;
  mix(
    other: SolidColorInput,
    t: number,
    duration: number,
    ease?: EasingFn,
    space?: ColorSpace,
  ): ThreadGenerator;
}

export interface ColorSignal extends ColorTweenMethods {
  /** Reads the current `Color` instance. */
  (): Color;
  /** Sets the color immediately. */
  (value: SolidColorInput): void;
  /** Smoothly tweens to `value` over `duration` seconds. */
  (value: SolidColorInput, duration: number, ease?: EasingFn, space?: ColorSpace): ThreadGenerator;
}

/**
 * Attaches `.r()`, `.g()`, `.b()`, `.a()`, `.hue()`, `.saturate()`, `.desaturate()`,
 * `.lighten()`, `.darken()`, `.contrast()`, `.brightness()`, `.hueRotate()`, and `.mix()`
 * directly onto any callable color signal (such as `shape.fill` and `shape.stroke`).
 */
export function attachColorTweenMethods<T extends object>(
  target: T,
  read: () => Color,
  write: (next: Color) => void,
): T & ColorTweenMethods {
  const tweenColor = function* (
    from: Color,
    to: Color,
    duration: number,
    ease: EasingFn = Easing.easeInOutCubic,
    space: ColorSpace = "srgb",
  ): ThreadGenerator {
    const dur = Math.max(1e-6, duration);
    let elapsed = 0;
    while (elapsed < dur) {
      write(Color.mix(from, to, ease(clamp01(elapsed / dur)), space));
      elapsed += yield;
    }
    write(to);
  };

  const makeChannelAccessor = (
    getter: (c: Color) => number,
    setter: (c: Color, v: number) => Color,
  ) =>
    ((value?: number, duration?: number, ease?: EasingFn) => {
      const cur = read();
      if (value === undefined) return getter(cur);
      if (duration === undefined) {
        write(setter(cur, value));
        return;
      }
      const start = getter(cur);
      const dur = Math.max(1e-6, duration);
      const fn = ease ?? Easing.easeInOutCubic;
      return (function* (): ThreadGenerator {
        let elapsed = 0;
        while (elapsed < dur) {
          write(setter(read(), lerp(start, value, fn(clamp01(elapsed / dur)))));
          elapsed += yield;
        }
        write(setter(read(), value));
      })();
    }) as ColorTweenMethods["r"];

  const makeTransformMethod = (apply: (c: Color, amount: number) => Color) =>
    ((amount: number, duration?: number, ease?: EasingFn) => {
      const cur = read();
      const targetColor = apply(cur, amount);
      if (duration === undefined) {
        write(targetColor);
        return targetColor;
      }
      return tweenColor(cur, targetColor, duration, ease);
    }) as ColorTweenMethods["saturate"];

  const ext = target as T & ColorTweenMethods;
  ext.r = makeChannelAccessor(
    (c) => c.r,
    (c, v) => new Color(v, c.g, c.b, c.a),
  );
  ext.g = makeChannelAccessor(
    (c) => c.g,
    (c, v) => new Color(c.r, v, c.b, c.a),
  );
  ext.b = makeChannelAccessor(
    (c) => c.b,
    (c, v) => new Color(c.r, c.g, v, c.a),
  );
  ext.a = makeChannelAccessor(
    (c) => c.a,
    (c, v) => c.withAlpha(v),
  );
  ext.hue = makeChannelAccessor(
    (c) => c.toHSL()[0],
    (c, v) => c.hue(v),
  );

  ext.saturate = makeTransformMethod((c, a) => c.saturate(a));
  ext.desaturate = makeTransformMethod((c, a) => c.desaturate(a));
  ext.lighten = makeTransformMethod((c, a) => c.lighten(a));
  ext.darken = makeTransformMethod((c, a) => c.darken(a));
  ext.contrast = makeTransformMethod((c, f) => c.contrast(f));
  ext.brightness = makeTransformMethod((c, f) => c.brightness(f));
  // True signed hue rotation (handles full 360°, 720°, negative angles without shortest-path collapse!)
  ext.hueRotate = ((degrees: number, duration?: number, ease?: EasingFn) => {
    const start = read();
    if (duration === undefined) {
      const next = start.hueRotate(degrees);
      write(next);
      return next;
    }
    const [h0, s0, l0] = start.toHSL();
    const a0 = start.a;
    const dur = Math.max(1e-6, duration);
    const fn = ease ?? Easing.easeInOutCubic;
    return (function* (): ThreadGenerator {
      let elapsed = 0;
      while (elapsed < dur) {
        const k = fn(clamp01(elapsed / dur));
        write(Color.hsl(normalizeHue(h0 + degrees * k), s0, l0, a0));
        elapsed += yield;
      }
      write(Color.hsl(normalizeHue(h0 + degrees), s0, l0, a0));
    })();
  }) as ColorTweenMethods["hueRotate"];

  ext.mix = ((
    other: SolidColorInput,
    t = 0.5,
    durationOrSpace?: number | ColorSpace,
    ease?: EasingFn,
    space?: ColorSpace,
  ) => {
    const cur = read();
    if (typeof durationOrSpace === "number") {
      const targetColor = Color.mix(cur, other, t, space ?? "srgb");
      return tweenColor(cur, targetColor, durationOrSpace, ease, space ?? "srgb");
    }
    const next = Color.mix(cur, other, t, durationOrSpace ?? "srgb");
    write(next);
    return next;
  }) as ColorTweenMethods["mix"];

  return ext;
}

/**
 * Creates a reactive, tweenable `ColorSignal` with channel and perceptual adjustment tweens:
 * `c.r()`, `c.g()`, `c.b()`, `c.a()`, `c.hue()`, `c.saturate()`, `c.contrast()`, `c.lighten()`,
 * `c.darken()`, `c.brightness()`, `c.hueRotate()`, and `c.mix()`.
 */
export function createColorSignal(initial: SolidColorInput): ColorSignal {
  let current = Color.solid(initial);

  const sig = ((
    value?: SolidColorInput,
    duration?: number,
    ease?: EasingFn,
    space?: ColorSpace,
  ) => {
    if (value === undefined) return current;
    const target = Color.solid(value);
    if (duration === undefined) {
      current = target;
      return;
    }
    const from = current;
    const dur = Math.max(1e-6, duration);
    const fn = ease ?? Easing.easeInOutCubic;
    const sp = space ?? "srgb";
    return (function* (): ThreadGenerator {
      let elapsed = 0;
      while (elapsed < dur) {
        current = Color.mix(from, target, fn(clamp01(elapsed / dur)), sp);
        elapsed += yield;
      }
      current = target;
    })();
  }) as ColorSignal;

  return attachColorTweenMethods(
    sig,
    () => current,
    (next) => {
      current = next;
    },
  );
}
