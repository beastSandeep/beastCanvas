import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export type VoronoiTextureMode = "distance" | "f2" | "smooth-f1" | "edge" | "cells";
export type VoronoiDistanceMetric = "euclidean" | "manhattan" | "chebyshev" | "minkowski";

export interface VoronoiTextureOptions extends BaseProceduralTextureOptions {
  /** Voronoi feature mode (matches Blender's Feature socket). @default "distance" */
  mode?: VoronoiTextureMode;
  /** Distance metric (matches Blender's Distance socket). @default "euclidean" */
  metric?: VoronoiDistanceMetric;
  /** Exponent used when `metric === "minkowski"`. @default 0.5 */
  exponent?: number;
  /** Smoothness factor used when `mode === "smooth-f1"`. @default 0.25 */
  smoothness?: number;
  /** Feature-point randomness within each grid cell (`0..1`, Blender's Randomness). @default 1 */
  jitter?: number;
  /** Edge border width used in `"edge"` mode. @default 0.08 */
  edgeWidth?: number;
  /** Output per-cell random RGB color (like Blender's `Color` socket). @default false */
  colorOutput?: boolean;
}

const VORONOI_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uScale;
uniform float uSeed;
uniform vec2 uOffset;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;

uniform int uMode;
uniform int uMetric;
uniform float uExponent;
uniform float uSmoothness;
uniform float uJitter;
uniform float uEdgeWidth;
uniform int uColorOutput;

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + uSeed * 0.071);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec3 hash23(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + uSeed * 0.091);
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float voronoiDist(vec2 a) {
  if (uMetric == 1) return abs(a.x) + abs(a.y);
  if (uMetric == 2) return max(abs(a.x), abs(a.y));
  if (uMetric == 3) {
    float e = max(0.05, uExponent);
    return pow(pow(abs(a.x), e) + pow(abs(a.y), e), 1.0 / e);
  }
  return length(a);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv * vec2(aspect, 1.0)) * uScale + uOffset;

  vec2 n = floor(p);
  vec2 f = fract(p);

  float d1 = 8.0;
  float d2 = 8.0;
  float smoothD = 0.0;
  vec3 cellColor = vec3(0.0);

  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 rnd = hash22(n + g);
      vec2 anim = 0.5 + 0.5 * sin(uTime * uSpeed + 6.2831853 * rnd);
      vec2 feature = g + mix(vec2(0.5), anim, clamp(uJitter, 0.0, 1.0));
      float d = voronoiDist(feature - f);

      if (uMode == 2) {
        float h = clamp(uSmoothness, 0.001, 1.0);
        float k = 1.0 - smoothstep(0.0, h * 1.414, d - smoothD);
        smoothD = mix(smoothD, d, k) - k * (1.0 - k) * h;
        if (x == -1 && y == -1) smoothD = d;
      }

      if (d < d1) {
        d2 = d1;
        d1 = d;
        cellColor = hash23(n + g);
      } else if (d < d2) {
        d2 = d;
      }
    }
  }

  float v = 0.0;
  if (uMode == 0) {
    v = clamp(d1, 0.0, 1.0);
  } else if (uMode == 1) {
    v = clamp(d2, 0.0, 1.0);
  } else if (uMode == 2) {
    v = clamp(smoothD, 0.0, 1.0);
  } else if (uMode == 3) {
    float edge = d2 - d1;
    v = 1.0 - smoothstep(0.0, max(0.001, uEdgeWidth), edge);
  } else {
    v = dot(cellColor, vec3(0.299, 0.587, 0.114));
  }

  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
  }

  if (uColorOutput == 1) {
    vec3 rgb = uInvert > 0.5 ? (1.0 - cellColor) : cellColor;
    fragColor = vec4(rgb, v);
    return;
  }

  // Opaque grayscale (black = 0, white = 1) matching Blender's Fac socket; luma masking turns black transparent and white opaque.
  fragColor = vec4(vec3(v), 1.0);
}
`;

/**
 * Blender-inspired GPU **VoronoiTexture** (`distance`, `f2`, `smooth-f1`, `edge`, `cells`)
 * with distance metrics (`euclidean`, `manhattan`, `chebyshev`, `minkowski`) and optional RGB cell color.
 */
export class VoronoiTexture extends ProceduralTexture {
  private _mode: VoronoiTextureMode;
  private _metric: VoronoiDistanceMetric;
  private _exponent: number;
  private _smoothness: number;
  private _jitter: number;
  private _edgeWidth: number;
  private _colorOutput: boolean;

  /**
   * Creates a new `VoronoiTexture`.
   *
   * **Options**
   * - `mode?`: Voronoi feature mode (matches Blender's Feature socket). Default: `"distance"`
   * - `metric?`: Distance metric (matches Blender's Distance socket). Default: `"euclidean"`
   * - `exponent?`: Exponent used when `metric === "minkowski"`. Default: `0.5`
   * - `smoothness?`: Smoothness factor used when `mode === "smooth-f1"`. Default: `0.25`
   * - `jitter?`: Feature-point randomness within each grid cell (`0..1`, Blender's Randomness). Default: `1`
   * - `edgeWidth?`: Edge border width used in `"edge"` mode. Default: `0.08`
   * - `colorOutput?`: Output per-cell random RGB color (like Blender's `Color` socket). Default: `false`
   *
   * **Inherited from `BaseProceduralTextureOptions`**
   * - `width?`: Backing-store width in pixels. Default: `512`
   * - `height?`: Backing-store height in pixels. Default: `512`
   * - `scale?`: Pattern frequency/scale multiplier. Default: `6`
   * - `seed?`: Deterministic seed offset. Default: `0`
   * - `offset?`: UV translation offset `[x, y]`. Default: `[0, 0]`
   * - `speed?`: Animation speed multiplier (`0` = static, cached after first render). Default: `0`
   * - `contrast?`: Output contrast multiplier around `0.5`. Default: `1`
   * - `brightness?`: Output brightness additive offset. Default: `0`
   * - `threshold?`: Optional smoothstep threshold in `[0..1]`; omit or set `< 0` for raw continuous values.
   * - `softness?`: Edge softness around `threshold`. Default: `0.15`
   * - `invert?`: Invert output (`1 - v`). Default: `false`
   * - `wrap?`: WebGL2 texture wrap mode when sampled. Default: `"repeat"`
   */
  constructor(options: VoronoiTextureOptions = {}) {
    super(options);
    this._mode = options.mode ?? "distance";
    this._metric = options.metric ?? "euclidean";
    this._exponent = options.exponent ?? 0.5;
    this._smoothness = options.smoothness ?? 0.25;
    this._jitter = options.jitter ?? 1.0;
    this._edgeWidth = options.edgeWidth ?? 0.08;
    this._colorOutput = options.colorOutput ?? false;
  }

  get mode(): VoronoiTextureMode {
    return this._mode;
  }
  set mode(value: VoronoiTextureMode) {
    if (value !== this._mode) {
      this._mode = value;
      this.markDirty();
    }
  }

  get metric(): VoronoiDistanceMetric {
    return this._metric;
  }
  set metric(value: VoronoiDistanceMetric) {
    if (value !== this._metric) {
      this._metric = value;
      this.markDirty();
    }
  }

  get exponent(): number {
    return this._exponent;
  }
  set exponent(value: number) {
    if (value !== this._exponent) {
      this._exponent = value;
      this.markDirty();
    }
  }

  get smoothness(): number {
    return this._smoothness;
  }
  set smoothness(value: number) {
    if (value !== this._smoothness) {
      this._smoothness = value;
      this.markDirty();
    }
  }

  get jitter(): number {
    return this._jitter;
  }
  set jitter(value: number) {
    if (value !== this._jitter) {
      this._jitter = value;
      this.markDirty();
    }
  }

  get edgeWidth(): number {
    return this._edgeWidth;
  }
  set edgeWidth(value: number) {
    if (value !== this._edgeWidth) {
      this._edgeWidth = value;
      this.markDirty();
    }
  }

  get colorOutput(): boolean {
    return this._colorOutput;
  }
  set colorOutput(value: boolean) {
    if (value !== this._colorOutput) {
      this._colorOutput = value;
      this.markDirty();
    }
  }

  protected getFragmentShader(): string {
    return VORONOI_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const modeIndex =
      this._mode === "distance"
        ? 0
        : this._mode === "f2"
          ? 1
          : this._mode === "smooth-f1"
            ? 2
            : this._mode === "edge"
              ? 3
              : 4;
    const metricIndex =
      this._metric === "euclidean"
        ? 0
        : this._metric === "manhattan"
          ? 1
          : this._metric === "chebyshev"
            ? 2
            : 3;
    return {
      uMode: modeIndex,
      uMetric: metricIndex,
      uExponent: this._exponent,
      uSmoothness: this._smoothness,
      uJitter: this._jitter,
      uEdgeWidth: this._edgeWidth,
      uColorOutput: this._colorOutput ? 1 : 0,
    };
  }
}
