import { RGBA, UniformValue } from "../types";
import { parseColor } from "../utils";

/** Maximum color stops uploaded per gradient shader uniform array. */
export const MAX_GRADIENT_STOPS = 8;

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

/** Curated palette suggestions surfaced in IDE autocomplete (any CSS hex/rgb string is still accepted). */
export type SuggestedColor =
  | "#38bdf8"
  | "#7dd3fc"
  | "#818cf8"
  | "#a855f7"
  | "#c084fc"
  | "#f472b6"
  | "#f43f5e"
  | "#ef4444"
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

/** Any solid color representation accepted by `Color` and shape props. */
export type SolidColorInput = Color | RGBA | [number, number, number] | SuggestedColor | (string & {});

/** Any solid color OR gradient accepted by shape `fill` / `stroke`. */
export type FillInput = SolidColorInput | Gradient;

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
        offset: Math.max(0, Math.min(1, s.offset)),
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

/**
 * Unified Color helper for creating solid colors and gradients.
 *
 * Examples:
 *   Color.solid("#3b82f6")
 *   Color.rgba(255, 100, 50, 200)
 *   Color.linear({ angle: 45, stops: [{ offset: 0, color: "#06b6d4" }, { offset: 1, color: "#3b82f6" }] })
 *   Color.radial({ radius: 0.6, stops: [{ offset: 0, color: "#fde047" }, { offset: 1, color: "#f43f5e" }] })
 */
export class Color {
  readonly rgba: RGBA;

  constructor(input: SolidColorInput) {
    this.rgba = Color.toRGBA(input);
  }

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

  /** Returns a copy of this color with a new alpha `[0..1]`. */
  withAlpha(alpha: number): Color {
    return new Color([this.r, this.g, this.b, Math.max(0, Math.min(1, alpha))]);
  }

  /** Returns a normalized `[r, g, b, a]` tuple in `0..1`. */
  toRGBA(): RGBA {
    return [this.r, this.g, this.b, this.a];
  }

  /** Creates a solid `Color` from hex string, `[0..1]`, or `[0..255]` tuple. */
  static solid(input: SolidColorInput): Color {
    return new Color(input);
  }

  /** Creates a solid `Color` from a hex string (`#rgb`, `#rrggbb`, `#rrggbbaa`). */
  static hex(value: string): Color {
    return new Color(value);
  }

  /** Creates a solid `Color` from RGB channels (`0..1` or `0..255`). */
  static rgb(r: number, g: number, b: number): Color {
    return new Color([r, g, b, r > 1 || g > 1 || b > 1 ? 255 : 1]);
  }

  /** Creates a solid `Color` from RGBA channels (`0..1` or `0..255`). */
  static rgba(r: number, g: number, b: number, a: number): Color {
    return new Color([r, g, b, a]);
  }

  /** Creates a `LinearGradient` fill. */
  static linear(options: LinearGradientOptions): LinearGradient {
    return new LinearGradient(options);
  }

  /** Creates a `RadialGradient` fill. */
  static radial(options: RadialGradientOptions): RadialGradient {
    return new RadialGradient(options);
  }

  /** Resolves any `SolidColorInput` to a normalized `[r, g, b, a]` tuple. */
  static toRGBA(input: SolidColorInput): RGBA {
    if (input instanceof Color) {
      return [input.r, input.g, input.b, input.a];
    }
    const [r, g, b, a = 1] =
      typeof input === "string" ? parseColor(input) : input.length === 3 ? [...input, 1] : input;
    return parseColor([r, g, b, a]);
  }

  /** Smoothly interpolates between two solid colors (`t` clamped to `[0, 1]`). */
  static lerp(from: SolidColorInput, to: SolidColorInput, t: number): Color {
    const k = Math.max(0, Math.min(1, t));
    const a = Color.toRGBA(from);
    const b = Color.toRGBA(to);
    return Color.rgba(
      a[0] + (b[0] - a[0]) * k,
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
      a[3] + (b[3] - a[3]) * k,
    );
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
