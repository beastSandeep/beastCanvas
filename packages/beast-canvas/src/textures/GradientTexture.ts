import { Color, SolidColorInput } from "../core/Color";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export type GradientTextureType =
  | "linear"
  | "quadratic"
  | "easing"
  | "diagonal"
  | "spherical"
  | "quadratic-sphere"
  | "radial";

export interface GradientTextureOptions extends BaseProceduralTextureOptions {
  /** Gradient curve (matches Blender's Gradient Texture modes). @default "linear" */
  type?: GradientTextureType;
  /** Optional color at `0`. */
  colorA?: SolidColorInput;
  /** Optional color at `1`. */
  colorB?: SolidColorInput;
}

const GRADIENT_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform float uScale;
uniform vec2 uOffset;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;

uniform int uGradType;
uniform int uUseTint;
uniform vec4 uColorA;
uniform vec4 uColorB;

void main() {
  vec2 p = vUv + uOffset;
  if (uGradType == 4 || uGradType == 5 || uGradType == 6) {
    // Center spherical/radial gradients at (0.5, 0.5)
    p = (p - 0.5) * 2.0 * max(0.001, uScale / 6.0);
  } else {
    p = p * max(0.001, uScale / 6.0);
  }

  float v = 0.0;
  if (uGradType == 0) {
    v = clamp(p.x, 0.0, 1.0);
  } else if (uGradType == 1) {
    float x = clamp(p.x, 0.0, 1.0);
    v = x * x;
  } else if (uGradType == 2) {
    float x = clamp(p.x, 0.0, 1.0);
    v = x * x * (3.0 - 2.0 * x);
  } else if (uGradType == 3) {
    v = clamp((p.x + p.y) * 0.5, 0.0, 1.0);
  } else if (uGradType == 4) {
    v = clamp(1.0 - length(p), 0.0, 1.0);
  } else if (uGradType == 5) {
    float r = clamp(1.0 - length(p), 0.0, 1.0);
    v = r * r;
  } else {
    v = fract(atan(p.y, p.x) / 6.2831853 + 0.5 + uTime * uSpeed * 0.25);
  }

  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
  }

  if (uUseTint == 1) {
    vec4 tinted = mix(uColorA, uColorB, v);
    fragColor = vec4(tinted.rgb, tinted.a);
    return;
  }

  fragColor = vec4(vec3(v), 1.0);
}
`;

/**
 * Blender-inspired GPU **GradientTexture** (`linear`, `quadratic`, `easing`,
 * `diagonal`, `spherical`, `quadratic-sphere`, `radial`).
 *
 * Without `colorA` and `colorB`, outputs grayscale (`vec3(v)`).
 */
export class GradientTexture extends ProceduralTexture {
  private _type: GradientTextureType;
  private _colorA: SolidColorInput | null;
  private _colorB: SolidColorInput | null;

  /**
   * Creates a GPU gradient texture.
   *
   * **Gradient options**
   * - `type`: `"linear"` | `"quadratic"` | `"easing"` | `"diagonal"` | `"spherical"` | `"quadratic-sphere"` | `"radial"` (angular sweep). Default: `"linear"`
   * - `colorA`: Color at gradient value `0` (optional; grayscale if omitted).
   * - `colorB`: Color at gradient value `1` (optional; grayscale if omitted).
   *
   * **Inherited procedural options**
   * - `width` / `height`: Backing-store size in px. Default: `512`
   * - `scale`: Pattern frequency/scale multiplier. Default: `6`
   * - `offset`: UV offset `[x, y]`. Default: `[0, 0]`
   * - `speed`: Animation speed (`0` = static, affects `"radial"` sweep). Default: `0`
   * - `seed`: Deterministic seed offset. Default: `0`
   * - `contrast`: Contrast multiplier around `0.5`. Default: `1`
   * - `brightness`: Additive brightness offset. Default: `0`
   * - `threshold`: Optional smoothstep cutoff in `[0..1]` (`< 0` disables).
   * - `softness`: Edge softness around `threshold`. Default: `0.15`
   * - `invert`: Flip output (`1 - v`). Default: `false`
   * - `wrap`: WebGL2 wrap mode (`"repeat"` | `"mirrored-repeat"` | `"clamp-to-edge"`). Default: `"repeat"`
   */
  constructor(options: GradientTextureOptions = {}) {
    super(options);
    this._type = options.type ?? "linear";
    this._colorA = options.colorA ?? null;
    this._colorB = options.colorB ?? null;
  }

  get type(): GradientTextureType {
    return this._type;
  }
  set type(value: GradientTextureType) {
    if (value !== this._type) {
      this._type = value;
      this.markDirty();
    }
  }

  get colorA(): SolidColorInput | null {
    return this._colorA;
  }
  set colorA(value: SolidColorInput | null) {
    this._colorA = value;
    this.markDirty();
  }

  get colorB(): SolidColorInput | null {
    return this._colorB;
  }
  set colorB(value: SolidColorInput | null) {
    this._colorB = value;
    this.markDirty();
  }

  protected getFragmentShader(): string {
    return GRADIENT_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const typeMap: Record<GradientTextureType, number> = {
      linear: 0,
      quadratic: 1,
      easing: 2,
      diagonal: 3,
      spherical: 4,
      "quadratic-sphere": 5,
      radial: 6,
    };
    const useTint = this._colorA !== null || this._colorB !== null;
    return {
      uGradType: typeMap[this._type],
      uUseTint: useTint ? 1 : 0,
      uColorA: Color.toRGBA(this._colorA ?? "#000000"),
      uColorB: Color.toRGBA(this._colorB ?? "#ffffff"),
    };
  }
}
